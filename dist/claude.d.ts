import type { ClaudeCodeOptions, SessionOptions, ResultMessage, StreamMessage } from "./types.js";
export declare class ClaudeTimeoutError extends Error {
    constructor(timeoutMs: number);
}
/**
 * Send a single prompt and get the result back.
 */
export declare function prompt(text: string, options?: ClaudeCodeOptions): Promise<ResultMessage>;
/**
 * Send a prompt and get a streaming async iterator of messages.
 */
export declare function stream(text: string, options?: ClaudeCodeOptions): AsyncGenerator<StreamMessage>;
/**
 * Multi-turn conversation session.
 * Maintains a session ID so claude remembers context across calls.
 */
export declare class Session {
    readonly sessionId: string;
    private options;
    private turnCount;
    constructor(options?: SessionOptions);
    prompt(text: string): Promise<ResultMessage>;
    stream(text: string, options?: {
        includePartialMessages?: boolean;
    }): AsyncGenerator<StreamMessage>;
    private buildOptions;
}
