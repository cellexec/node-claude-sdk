import { spawn } from "child_process";
export function buildArgs(options) {
    const args = [
        "--output-format", "stream-json",
        "--verbose",
        "--input-format", "stream-json",
        // lean startup: skip chrome, skills, and user MCP servers
        "--no-chrome",
        "--disable-slash-commands",
    ];
    // Only add strict-mcp-config if user didn't provide their own
    if (!options.mcpConfig?.length) {
        args.push("--mcp-config", JSON.stringify({ mcpServers: {} }), "--strict-mcp-config");
    }
    if (options.includePartialMessages) {
        args.push("--include-partial-messages");
    }
    if (options.model)
        args.push("--model", options.model);
    if (options.systemPrompt !== undefined)
        args.push("--system-prompt", options.systemPrompt);
    if (options.appendSystemPrompt)
        args.push("--append-system-prompt", options.appendSystemPrompt);
    if (options.permissionMode)
        args.push("--permission-mode", options.permissionMode);
    if (options.allowedTools !== undefined)
        args.push("--allowedTools", options.allowedTools.join(","));
    if (options.disallowedTools?.length)
        args.push("--disallowedTools", options.disallowedTools.join(","));
    if (options.maxBudgetUsd != null)
        args.push("--max-budget-usd", String(options.maxBudgetUsd));
    if (options.effort)
        args.push("--effort", options.effort);
    if (options.addDirs?.length) {
        for (const dir of options.addDirs)
            args.push("--add-dir", dir);
    }
    if (options.mcpConfig?.length)
        args.push("--mcp-config", ...options.mcpConfig);
    if (options.agents)
        args.push("--agents", JSON.stringify(options.agents));
    if (options.agent)
        args.push("--agent", options.agent);
    if (options.dangerouslySkipPermissions)
        args.push("--dangerously-skip-permissions");
    if (options.jsonSchema)
        args.push("--json-schema", JSON.stringify(options.jsonSchema));
    if (options.resume)
        args.push("--resume", options.resume);
    else if (options.sessionId)
        args.push("--session-id", options.sessionId);
    // setting-sources: empty string to skip loading user/project settings
    args.push("--setting-sources", "");
    return args;
}
export function spawnClaude(args, options) {
    const env = { ...process.env };
    delete env.CLAUDECODE;
    return spawn("claude", args, {
        cwd: options.cwd,
        env,
        stdio: ["pipe", "pipe", "pipe"],
    });
}
const DEFAULT_TIMEOUT_MS = 120_000;
export function getTimeoutMs(options) {
    if (options.timeoutMs === 0)
        return 0;
    return options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
}
