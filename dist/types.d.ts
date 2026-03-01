export type Model = "opus" | "sonnet" | "haiku" | (string & {});
export type PermissionMode = "default" | "acceptEdits" | "bypassPermissions" | "plan" | "dontAsk";
export type EffortLevel = "low" | "medium" | "high";
export interface ClaudeCodeOptions {
    /** Working directory for the claude process */
    cwd?: string;
    /** Model to use (e.g. "sonnet", "opus", "haiku" or full model ID) */
    model?: Model;
    /** System prompt override */
    systemPrompt?: string;
    /** Append to default system prompt instead of replacing */
    appendSystemPrompt?: string;
    /** Permission mode */
    permissionMode?: PermissionMode;
    /** Allowed tools (e.g. ["Bash(git:*)", "Edit", "Read"]) */
    allowedTools?: string[];
    /** Disallowed tools */
    disallowedTools?: string[];
    /** Max budget in USD */
    maxBudgetUsd?: number;
    /** Effort level */
    effort?: EffortLevel;
    /** Additional directories to allow tool access to */
    addDirs?: string[];
    /** MCP config file paths or JSON strings */
    mcpConfig?: string[];
    /** Custom agents JSON */
    agents?: Record<string, {
        description: string;
        prompt: string;
    }>;
    /** Agent to use for the session */
    agent?: string;
    /** Disable session persistence */
    noSessionPersistence?: boolean;
    /** Skip all permission checks (only for sandboxed environments) */
    dangerouslySkipPermissions?: boolean;
    /** JSON Schema for structured output */
    jsonSchema?: object;
    /** Abort signal */
    signal?: AbortSignal;
    /** Timeout in milliseconds (default: 120000). Set to 0 to disable. */
    timeoutMs?: number;
    /** Include partial message chunks (token-level streaming deltas) */
    includePartialMessages?: boolean;
    /** Use a specific session ID (creates a new session with this ID) */
    sessionId?: string;
    /** Resume a previous session by ID */
    resume?: string;
}
export interface SessionOptions extends ClaudeCodeOptions {
}
export interface SystemMessage {
    type: "system";
    subtype: "init";
    cwd: string;
    session_id: string;
    tools: string[];
}
export interface AssistantMessage {
    type: "assistant";
    message: {
        model: string;
        id: string;
        role: "assistant";
        content: ContentBlock[];
        stop_reason: string | null;
        usage: Usage;
    };
    session_id: string;
}
export interface ContentBlock {
    type: "text" | "tool_use" | "tool_result";
    text?: string;
    id?: string;
    name?: string;
    input?: unknown;
}
export interface Usage {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens: number;
    cache_read_input_tokens: number;
}
export interface StreamEvent {
    type: "stream_event";
    event: {
        type: "message_start" | "content_block_start" | "content_block_delta" | "content_block_stop" | "message_delta" | "message_stop";
        index?: number;
        delta?: {
            type: string;
            text?: string;
        };
        content_block?: ContentBlock;
        message?: AssistantMessage["message"];
    };
    session_id: string;
}
export interface ResultMessage {
    type: "result";
    subtype: "success" | "error";
    is_error: boolean;
    duration_ms: number;
    duration_api_ms: number;
    num_turns: number;
    result: string;
    stop_reason: string | null;
    session_id: string;
    total_cost_usd: number;
    usage: Usage & {
        server_tool_use?: {
            web_search_requests: number;
            web_fetch_requests: number;
        };
    };
}
export interface RateLimitEvent {
    type: "rate_limit_event";
    rate_limit_info: {
        status: string;
        resetsAt: number;
        rateLimitType: string;
    };
    session_id: string;
}
export type StreamMessage = SystemMessage | AssistantMessage | StreamEvent | ResultMessage | RateLimitEvent;
