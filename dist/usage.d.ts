export interface DailyActivity {
    date: string;
    messageCount: number;
    sessionCount: number;
    toolCallCount: number;
}
export interface DailyModelTokens {
    date: string;
    tokensByModel: Record<string, number>;
}
export interface ModelTokenUsage {
    inputTokens: number;
    outputTokens: number;
    cacheReadInputTokens: number;
    cacheCreationInputTokens: number;
}
export interface LongestSession {
    sessionId: string;
    duration: number;
    messageCount: number;
    timestamp: string;
}
export interface UsageStats {
    version: number;
    lastComputedDate: string;
    dailyActivity: DailyActivity[];
    dailyModelTokens: DailyModelTokens[];
    modelUsage: Record<string, ModelTokenUsage>;
    totalSessions: number;
    totalMessages: number;
    longestSession: LongestSession;
    firstSessionDate: string;
    hourCounts: Record<string, number>;
}
export declare function getUsage(): Promise<UsageStats | null>;
