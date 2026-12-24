import type { MacroExpander } from "./index";

const frameLimit = 2 * 1024 * 1024;
const encoder = new TextEncoder();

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
  const lines = block.split(/\r\n?|\n/);
  const isData = (line: string) => line === "data" || line.startsWith("data:");
  const data = lines.filter(isData);
  if (!data.length) return block;
  const text = data.map(line => line.slice(5).replace(/^ /, "")).join("\n");
  const result = rewrite(text, expander, lines.filter(line => line.startsWith("event:")).at(-1)?.slice(6).trim());
  if (text === result) return block;
  const metadata = lines.filter(line => !isData(line));
  return [...metadata, "data: " + result].join("\n");
}

/** Frame only opted-in backend responses. Leave all other streams byte-transparent. */
export function macroFrames(headers: Headers, expander: MacroExpander): Transformer<Uint8Array, Uint8Array> | undefined {
  const type = headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  const sse = type === "text/event-stream";
  const lines = type === "application/x-ndjson" || type === "application/ndjson" || type === "application/jsonl";
  if (!sse && !lines && type !== "application/json" && type !== "application/a2ui+json") return;
  for (const name of ["content-length", "content-encoding", "etag", "content-md5"]) headers.delete(name);

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  let block = "";
  let size = 0;
  let afterCR = false;
  function append(bytes: Uint8Array) {
    size += bytes.length;
    if (size > frameLimit) throw new RangeError("Macro frame too large");
    pending += decoder.decode(bytes, { stream: true });
  }
  function emit(frame: string, suffix: string, controller: TransformStreamDefaultController<Uint8Array>) {
    const result = sse ? event(frame, expander) : rewrite(frame, expander);
    controller.enqueue(encoder.encode(result + suffix));
  }
  return {
    transform(chunk, controller) {
      if (!sse && !lines) {
        append(chunk);
        return;
      }
      // Scan only the new bytes. CR and LF cannot occur inside a UTF-8 code point.
      let start = 0;
      for (let i = 0; i < chunk.length; i++) {
        const byte = chunk[i];
        const skip = afterCR && byte === 10;
        afterCR = byte === 13;
        if (skip) {
          start = i + 1;
          continue;
        }
        if (!afterCR && byte !== 10) continue;
        append(chunk.subarray(start, i));
        start = i + 1;
        const line = pending + decoder.decode();
        pending = "";
        if (sse && line) {
          block += line + "\n";
          size++;
        } else {
          emit(sse ? block.slice(0, -1) : line, sse ? "\n\n" : "\n", controller);
          block = "";
          size = 0;
        }
      }
      append(chunk.subarray(start));
    },
    flush(controller) {
      const tail = block + pending + decoder.decode();
      if (tail) emit(tail, sse ? "\n\n" : "", controller);
    },
  };
}
