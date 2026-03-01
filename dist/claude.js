import { randomUUID } from "crypto";
import { buildArgs, spawnClaude, getTimeoutMs } from "./process.js";
export class ClaudeTimeoutError extends Error {
    constructor(timeoutMs) {
        super(`Claude CLI did not respond within ${timeoutMs}ms. ` +
            `This usually means another Claude Code session is active and consuming the rate limit. ` +
            `Close other claude sessions and retry.`);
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
async function* runClaude(text, options) {
    const args = buildArgs(options);
    const child = spawnClaude(args, options);
    const timeoutMs = getTimeoutMs(options);
    if (options.signal) {
        options.signal.addEventListener("abort", () => child.kill(), {
            once: true,
        });
    }
    // Queue for async iteration
    const queue = [];
    let resolve = null;
    let gotFirstMessage = false;
    function push(item) {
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
    child.stdout.on("data", (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
            if (!line.trim())
                continue;
            try {
                const msg = JSON.parse(line);
                gotFirstMessage = true;
                if (timer)
                    clearTimeout(timer);
                // Route control_response internally (for initialize handshake)
                if (msg.type === "control_response") {
                    handleControlResponse(msg);
                    continue;
                }
                // Rate limit events: reset timeout, yield to caller
                if (msg.type === "rate_limit_event") {
                    // Don't let the timeout fire while CLI is retrying
                    if (timer)
                        clearTimeout(timer);
                }
                push(msg);
            }
            catch {
                // skip unparseable lines
            }
        }
    });
    // stderr is NOT an error — claude writes debug/status info there.
    // Just collect it for diagnostics on process failure.
    let stderrOutput = "";
    child.stderr.on("data", (chunk) => {
        stderrOutput += chunk.toString();
    });
    child.on("close", (code) => {
        if (timer)
            clearTimeout(timer);
        // Flush remaining buffer
        if (buffer.trim()) {
            try {
                const msg = JSON.parse(buffer);
                if (msg.type === "control_response") {
                    handleControlResponse(msg);
                }
                else {
                    push(msg);
                }
            }
            catch {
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
    child.on("error", (err) => push(err));
    // --- Initialize handshake (matching official SDK) ---
    // The CLI expects an initialize control request before processing user messages
    const pendingControlRequests = new Map();
    function handleControlResponse(msg) {
        const response = msg.response;
        if (!response)
            return;
        const requestId = response.request_id;
        const pending = pendingControlRequests.get(requestId);
        if (pending) {
            pendingControlRequests.delete(requestId);
            if (response.subtype === "error") {
                pending.reject(new Error(response.error || "Control request error"));
            }
            else {
                pending.resolve(response);
            }
        }
    }
    async function sendControlRequest(request) {
        const requestId = `req_${randomUUID().slice(0, 8)}`;
        const controlRequest = {
            type: "control_request",
            request_id: requestId,
            request,
        };
        return new Promise((res, rej) => {
            pendingControlRequests.set(requestId, { resolve: res, reject: rej });
            child.stdin.write(JSON.stringify(controlRequest) + "\n");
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
    }
    catch (err) {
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
    child.stdin.write(userMessage + "\n");
    child.stdin.end();
    // --- Yield messages ---
    while (true) {
        if (queue.length === 0) {
            await new Promise((r) => (resolve = r));
            resolve = null;
        }
        while (queue.length > 0) {
            const item = queue.shift();
            if (item === null)
                return;
            if (item instanceof Error)
                throw item;
            yield item;
        }
    }
}
/**
 * Send a single prompt and get the result back.
 */
export async function prompt(text, options = {}) {
    for await (const msg of runClaude(text, options)) {
        if (msg.type === "result")
            return msg;
    }
    throw new Error("Claude process ended without a result message");
}
/**
 * Send a prompt and get a streaming async iterator of messages.
 */
export async function* stream(text, options = {}) {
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
    sessionId;
    options;
    turnCount = 0;
    constructor(options = {}) {
        this.sessionId = options.sessionId ?? randomUUID();
        this.options = options;
    }
    async prompt(text) {
        const result = await prompt(text, this.buildOptions());
        this.turnCount++;
        return result;
    }
    async *stream(text, options = {}) {
        yield* runClaude(text, {
            ...this.buildOptions(),
            includePartialMessages: options.includePartialMessages ?? true,
        });
        this.turnCount++;
    }
    buildOptions() {
        if (this.turnCount === 0) {
            return { ...this.options, sessionId: this.sessionId };
        }
        return { ...this.options, resume: this.sessionId };
    }
}
