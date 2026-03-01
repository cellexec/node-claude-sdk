import type { StreamMessage } from "./types.js";
/** Extract just the text content from a stream, yielding each text delta */
export declare function streamText(iter: AsyncIterable<StreamMessage>): AsyncGenerator<string>;
/** Collect text deltas into a full string */
export declare function collectText(iter: AsyncIterable<StreamMessage>): Promise<string>;
/** Extract the result message from a stream */
export declare function getResult(iter: AsyncIterable<StreamMessage>): Promise<StreamMessage & {
    type: "result";
}>;
