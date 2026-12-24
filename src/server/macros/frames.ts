import { encoder, recordReader, sseFields } from "../inference/records";
import type { MacroExpander } from "./index";

function rewrite(text: string, expander: MacroExpander, eventType?: string) {
  if (text.trim() === "[DONE]" || !/^\s*[[{]/.test(text)) return text;
  const frame: unknown = JSON.parse(text);
  const expand = (value: unknown) => Array.isArray(value)
    ? expander.transformBatch(value) : expander.transformToTransport(value);
  if (Array.isArray(frame)) return JSON.stringify(expand(frame));
  const data = frame as Record<string, unknown>;
  if ((data.type ?? eventType) === "CUSTOM" && typeof data.name === "string" && data.name.toLowerCase() === "a2ui") {
    data.value = expand(data.value);
  } else if (data.type === "data-a2ui") {
    data.data = expand(data.data);
  } else if ("version" in data || "createSurface" in data || "updateComponents" in data) {
    return JSON.stringify(expand(frame));
  } else return text;
  return JSON.stringify(data);
}

function event(block: string, expander: MacroExpander) {
  const { metadata, text, eventType } = sseFields(block);
  const result = rewrite(text, expander, eventType);
  if (text === result) return block;
  return [...metadata, "data: " + result].join("\n");
}

/** Frame only opted-in backend responses. Leave all other streams byte-transparent. */
export function macroFrames(headers: Headers, expander: MacroExpander): Transformer<Uint8Array, Uint8Array> | undefined {
  const type = headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  const sse = type === "text/event-stream";
  const lines = type === "application/x-ndjson" || type === "application/ndjson" || type === "application/jsonl";
  if (!sse && !lines && type !== "application/json" && type !== "application/a2ui+json") return;
  for (const name of ["content-length", "content-encoding", "etag", "content-md5"]) headers.delete(name);

  const read = recordReader(sse, lines);
  function emit(frame: string, suffix: string, controller: TransformStreamDefaultController<Uint8Array>) {
    const result = sse ? event(frame, expander) : rewrite(frame, expander);
    controller.enqueue(encoder.encode(result + suffix));
  }
  return {
    transform(chunk, controller) {
      for (const frame of read(chunk)) emit(frame, sse ? "\n\n" : "\n", controller);
    },
    flush(controller) {
      for (const frame of read()) emit(frame, sse ? "\n\n" : "", controller);
    },
  };
}
