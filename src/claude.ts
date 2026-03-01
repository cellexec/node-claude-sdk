import { randomUUID } from "crypto";
import { buildArgs, spawnClaude, getTimeoutMs } from "./process.js";
import type {
  ClaudeCodeOptions,
  SessionOptions,
  ResultMessage,
  StreamMessage,
} from "./types.js";

export class ClaudeTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(
      `Claude CLI did not respond within ${timeoutMs}ms. ` +
        `This usually means another Claude Code session is active and consuming the rate limit. ` +
        `Close other claude sessions and retry.`
    );
    this.name = "ClaudeTimeoutError";
  }
}

/**
 * Core: spawn a claude process using the bidirectional stream-json protocol
 * (matching the official Claude Code SDK protocol) and yield parsed messages.
 *
 * Protocol:
 *   1. spawn claude --input-format stream-json --output-format stream-json --verbose
 *   2. send initialize control request via stdin
 *   3. wait for control_response to initialize
 *   4. send user message via stdin
 *   5. close stdin
 *   6. read NDJSON messages from stdout
 */
async function* runClaude(
  text: string,
  options: ClaudeCodeOptions
): AsyncGenerator<StreamMessage> {
  const args = buildArgs(options);
  const child = spawnClaude(args, options);
  const timeoutMs = getTimeoutMs(options);

  if (options.signal) {
    options.signal.addEventListener("abort", () => child.kill(), {
      once: true,
    });
  }

  // Queue for async iteration
  const queue: (StreamMessage | Error | null)[] = [];
  let resolve: (() => void) | null = null;
  let gotFirstMessage = false;

  function push(item: StreamMessage | Error | null) {
    queue.push(item);
    resolve?.();
  }

  const timer = timeoutMs
    ? setTimeout(() => {
        if (!gotFirstMessage) {
          child.kill();
          push(new ClaudeTimeoutError(timeoutMs));
        }
      }, timeoutMs)
    : undefined;

  // Read NDJSON from stdout
  let buffer = "";
  child.stdout!.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        gotFirstMessage = true;
        if (timer) clearTimeout(timer);

        // Route control_response internally (for initialize handshake)
        if (msg.type === "control_response") {
          handleControlResponse(msg);
          continue;
        }

        // Rate limit events: reset timeout, yield to caller
        if (msg.type === "rate_limit_event") {
          // Don't let the timeout fire while CLI is retrying
          if (timer) clearTimeout(timer);
        }

        push(msg);
      } catch {
        // skip unparseable lines
      }
    }
  });

  // stderr is NOT an error — claude writes debug/status info there.
  // Just collect it for diagnostics on process failure.
  let stderrOutput = "";
  child.stderr!.on("data", (chunk: Buffer) => {
    stderrOutput += chunk.toString();
  });

  child.on("close", (code: number | null) => {
    if (timer) clearTimeout(timer);
    // Flush remaining buffer
    if (buffer.trim()) {
      try {
        const msg = JSON.parse(buffer);
        if (msg.type === "control_response") {
          handleControlResponse(msg);
        } else {
          push(msg);
        }
      } catch {
        // ignore
      }
    }
    // Only treat non-zero exit as error (matching official SDK)
    if (code && code !== 0) {
      const errMsg = stderrOutput.trim() || `Claude CLI exited with code ${code}`;
      push(new Error(errMsg));
    }
    push(null);
  });

  child.on("error", (err: Error) => push(err));

  // --- Initialize handshake (matching official SDK) ---
  // The CLI expects an initialize control request before processing user messages
  const pendingControlRequests = new Map<
    string,
    { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }
  >();

  function handleControlResponse(msg: Record<string, unknown>) {
    const response = msg.response as Record<string, unknown> | undefined;
    if (!response) return;
    const requestId = response.request_id as string;
    const pending = pendingControlRequests.get(requestId);
    if (pending) {
      pendingControlRequests.delete(requestId);
      if (response.subtype === "error") {
        pending.reject(new Error((response.error as string) || "Control request error"));
      } else {
        pending.resolve(response);
      }
    }
  }

  async function sendControlRequest(
    request: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const requestId = `req_${randomUUID().slice(0, 8)}`;
    const controlRequest = {
      type: "control_request",
      request_id: requestId,
      request,
    };

    return new Promise<Record<string, unknown>>((res, rej) => {
      pendingControlRequests.set(requestId, { resolve: res, reject: rej });
      child.stdin!.write(JSON.stringify(controlRequest) + "\n");

      // Timeout for control requests
      setTimeout(() => {
        if (pendingControlRequests.has(requestId)) {
          pendingControlRequests.delete(requestId);
          rej(new Error(`Control request timed out: ${request.subtype}`));
        }
      }, 60_000);
    });
  }

  // Send initialize
  try {
    await sendControlRequest({
      subtype: "initialize",
      hooks: null,
      ...(options.agents ? { agents: options.agents } : {}),
    });
  } catch (err) {
    // If initialize fails, kill the process and bail
    child.kill();
    throw err;
  }

  // Send user message
  const userMessage = JSON.stringify({
    type: "user",
    session_id: "",
    message: { role: "user", content: text },
    parent_tool_use_id: null,
  });
  child.stdin!.write(userMessage + "\n");
  child.stdin!.end();

  // --- Yield messages ---
  while (true) {
    if (queue.length === 0) {
      await new Promise<void>((r) => (resolve = r));
      resolve = null;
    }
    while (queue.length > 0) {
      const item = queue.shift()!;
      if (item === null) return;
      if (item instanceof Error) throw item;
      yield item;
    }
  }
}

/**
 * Send a single prompt and get the result back.
 */
export async function prompt(
  text: string,
  options: ClaudeCodeOptions = {}
): Promise<ResultMessage> {
  for await (const msg of runClaude(text, options)) {
    if (msg.type === "result") return msg;
  }
  throw new Error("Claude process ended without a result message");
}

/**
 * Send a prompt and get a streaming async iterator of messages.
 */
export async function* stream(
  text: string,
  options: ClaudeCodeOptions = {}
): AsyncGenerator<StreamMessage> {
  yield* runClaude(text, {
    ...options,
    includePartialMessages: options.includePartialMessages ?? true,
  });
}

/**
 * Multi-turn conversation session.
 * Maintains a session ID so claude remembers context across calls.
 */
export class Session {
  readonly sessionId: string;
  private options: SessionOptions;
  private turnCount = 0;

  constructor(options: SessionOptions = {}) {
    this.sessionId = options.sessionId ?? randomUUID();
    this.options = options;
  }

  async prompt(text: string): Promise<ResultMessage> {
    const result = await prompt(text, this.buildOptions());
    this.turnCount++;
    return result;
  }

  async *stream(
    text: string,
    options: { includePartialMessages?: boolean } = {}
  ): AsyncGenerator<StreamMessage> {
    yield* runClaude(text, {
      ...this.buildOptions(),
      includePartialMessages: options.includePartialMessages ?? true,
    });
    this.turnCount++;
  }

  private buildOptions(): ClaudeCodeOptions {
    if (this.turnCount === 0) {
      return { ...this.options, sessionId: this.sessionId };
    }
    return { ...this.options, resume: this.sessionId };
  }
}
