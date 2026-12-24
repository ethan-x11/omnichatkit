import type { A2UIAgentToRendererMessage } from "../../a2ui/validation/types";
import { encoder, frameLimit, recordReader, sseFields } from "./records";
import { validateWithRetry, type ValidationRetryOptions } from "./validation";

export { InferenceValidationError } from "./message";
export { validateWithRetry, type ValidationRetryOptions } from "./validation";

export type TextChunk = { type: "text"; text: string };
export type A2UIRawFrame = { type: "a2ui"; payload: A2UIAgentToRendererMessage };
type Chunk = Uint8Array | string;
type Chunks = AsyncIterable<Chunk> | Iterable<Chunk>;

export interface InferenceFormatAdapter {
  parseStream(chunks: Chunks): AsyncIterable<TextChunk | A2UIRawFrame>;
}

export type InferenceOptions = ValidationRetryOptions & (
  | { format: "jsonl" | "sse" }
  | { format: "express"; compileExpress: (dsl: string) => unknown }
);

async function* frames(value: unknown, options: InferenceOptions): AsyncGenerator<A2UIRawFrame> {
  for (const payload of await validateWithRetry(value, options)) yield { type: "a2ui", payload };
}

// A provider may split a UTF-16 surrogate pair between string chunks.
async function* bytes(chunks: Chunks) {
  let high = "";
  for await (const chunk of chunks) {
    if (typeof chunk !== "string") {
      if (high) yield encoder.encode(high);
      high = "";
      yield chunk;
    } else {
      const text = high + chunk;
      high = /[\uD800-\uDBFF]$/.test(text) ? text.slice(-1) : "";
      yield encoder.encode(text.slice(0, text.length - high.length));
    }
  }
  if (high) yield encoder.encode(high);
}

async function* direct(chunks: Chunks, options: InferenceOptions): AsyncGenerator<TextChunk | A2UIRawFrame> {
  const sse = options.format === "sse";
  const read = recordReader(sse, !sse);
  async function* records() {
    for await (const chunk of bytes(chunks)) yield* read(chunk);
    yield* read();
  }
  for await (const record of records()) {
    const { text, eventType } = sse ? sseFields(record) : { text: record };
    if (eventType === "text" && text) yield { type: "text", text };
    else if (text.trim() === "[DONE]") return;
    else if (text.trim()) yield* frames(text, options);
  }
}

async function* express(
  chunks: Chunks, options: Extract<InferenceOptions, { format: "express" }>,
): AsyncGenerator<TextChunk | A2UIRawFrame> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let inside = false;
  let pending = "";
  let block = "";
  let size = 0;
  for await (const chunk of bytes(chunks)) {
    pending += decoder.decode(chunk, { stream: true });
    while (pending) {
      const tag = inside ? "</a2ui>" : "<a2ui>";
      const index = pending.indexOf(tag);
      // Hold only a possible delimiter prefix across chunks. Prose can stream immediately.
      let end = index;
      if (index < 0) {
        const last = pending.lastIndexOf("<");
        end = last >= 0 && tag.startsWith(pending.slice(last)) ? last : pending.length;
      }
      const part = pending.slice(0, end);
      if (inside) {
        size += encoder.encode(part).length;
        if (size > frameLimit) throw new RangeError("Express block too large");
        block += part;
      } else if (part) yield { type: "text", text: part };
      if (index < 0) {
        pending = pending.slice(end);
        break;
      }
      pending = pending.slice(end + tag.length);
      if (inside) {
        yield* frames(await options.compileExpress(block), options);
        block = "";
        size = 0;
      }
      inside = !inside;
    }
  }
  pending += decoder.decode();
  if (inside) throw new SyntaxError("Unclosed A2UI Express block");
  if (pending) yield { type: "text", text: pending };
}

export function createInferenceFormatAdapter(options: InferenceOptions): InferenceFormatAdapter {
  if (options.format === "express" ? typeof options.compileExpress !== "function" :
      !["jsonl", "sse"].includes(options.format)) throw new TypeError("Invalid inference format or compiler");
  return { parseStream: chunks => options.format === "express" ? express(chunks, options) : direct(chunks, options) };
}
