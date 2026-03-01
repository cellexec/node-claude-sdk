# node-claude-sdk

A lightweight TypeScript SDK for programmatically interacting with the [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code). Run prompts, stream responses, and manage multi-turn sessions — all from Node.js using your existing Claude Max plan.

## Install

```bash
npm install node-claude-sdk
```

Or from git:

```bash
npm install git+ssh://git@github.com:YOUR_USER/node-claude-sdk.git
```

## Quick Start

```ts
import { prompt, stream, Session } from "node-claude-sdk";

// Single prompt
const result = await prompt("Explain this codebase", {
  cwd: "./my-project",
  model: "sonnet",
});
console.log(result.result);

// Streaming
for await (const msg of stream("Refactor this file", { cwd: "." })) {
  if (msg.type === "stream_event") {
    process.stdout.write(msg.event.delta?.text ?? "");
  }
}

// Multi-turn session
const session = new Session({ cwd: "./my-project", model: "opus" });
await session.prompt("Read the README");
const followUp = await session.prompt("Now summarize it");
```

## API

### `prompt(text, options?)`

Send a single prompt and get the final result.

### `stream(text, options?)`

Send a prompt and get an async iterator of streaming messages.

### `new Session(options?)`

Create a multi-turn conversation that maintains context across calls.

### Helpers

- `streamText(iter)` — extract just the text deltas from a stream
- `collectText(iter)` — collect all text deltas into a string
- `getResult(iter)` — extract the result message from a stream
- `getUsage()` — read Claude Code usage stats from `~/.claude/stats-cache.json`

### Options

| Option | Type | Description |
|--------|------|-------------|
| `cwd` | `string` | Working directory for the Claude process |
| `model` | `string` | Model to use (`"opus"`, `"sonnet"`, `"haiku"`, or full ID) |
| `systemPrompt` | `string` | Override the system prompt |
| `permissionMode` | `string` | `"default"`, `"acceptEdits"`, `"bypassPermissions"`, etc. |
| `allowedTools` | `string[]` | Restrict available tools |
| `signal` | `AbortSignal` | Cancel the request |
| `timeoutMs` | `number` | Timeout in ms (default: 120000, 0 to disable) |

## Prerequisites

- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) installed and authenticated
- Node.js 18+

## License

MIT
