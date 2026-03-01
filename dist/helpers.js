/** Extract just the text content from a stream, yielding each text delta */
export async function* streamText(iter) {
    for await (const msg of iter) {
        if (msg.type === "stream_event" &&
            msg.event.type === "content_block_delta" &&
            msg.event.delta?.type === "text_delta" &&
            msg.event.delta.text) {
            yield msg.event.delta.text;
        }
    }
}
/** Collect text deltas into a full string */
export async function collectText(iter) {
    let result = "";
    for await (const chunk of streamText(iter)) {
        result += chunk;
    }
    return result;
}
/** Extract the result message from a stream */
export async function getResult(iter) {
    for await (const msg of iter) {
        if (msg.type === "result")
            return msg;
    }
    throw new Error("Stream ended without a result message");
}
