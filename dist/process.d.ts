import { type ChildProcess } from "child_process";
import type { ClaudeCodeOptions } from "./types.js";
export declare function buildArgs(options: ClaudeCodeOptions): string[];
export declare function spawnClaude(args: string[], options: ClaudeCodeOptions): ChildProcess;
export declare function getTimeoutMs(options: ClaudeCodeOptions): number;
