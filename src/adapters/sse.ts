import { frameBytes } from "../core/stream/frames";

const host = globalThis as unknown as {
  TextDecoder: new (label: string, options: { fatal: boolean }) => { decode(bytes: Uint8Array): string };
};

export function decode(bytes: Uint8Array): string {
  return new host.TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Bound the entire raw event before decoding, even when a peer never sends a newline. */
export async function* readSSE(chunks: AsyncIterable<Uint8Array>, limit: number) {
  let bytes = new Uint8Array(Math.min(limit, 4096));
  let length = 0;
  let lineStart = 0;
  let skipLF = false;
  const decoder = new host.TextDecoder("utf-8", { fatal: true });

  for await (const chunk of chunks) {
    for (const byte of chunk) {
      if (skipLF && byte === 10) {
        skipLF = false;
        continue;
      }
      skipLF = byte === 13;
      const newline = skipLF || byte === 10;
      if (newline && length === lineStart) {
        if (length) {
          const event = parseFields(decoder.decode(bytes.subarray(0, length)));
          if (event) yield event;
        }
        length = lineStart = 0;
        continue;
      }
      if (length === limit) throw new RangeError("Stream frame exceeds maxFrameBytes");
      if (length === bytes.length) {
        const expanded = new Uint8Array(Math.min(limit, length * 2));
        expanded.set(bytes);
        bytes = expanded;
      }
      bytes[length++] = newline ? 10 : byte;
      if (newline) lineStart = length;
    }
  }
}

function parseFields(record: string) {
  let event = "";
  const data: string[] = [];
  for (const line of record.split("\n")) {
    const colon = line.indexOf(":");
    const key = colon < 0 ? line : line.slice(0, colon);
    if (key !== "data" && key !== "event") continue;
    const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (key === "event") event = value;
    else data.push(value);
  }
  if (data.length) return { event, data: data.join("\n") };
}

/** The JSON reply to a non-turn request is one bounded frame. */
export async function readJSON(chunks: AsyncIterable<Uint8Array>, limit: number) {
  const parts: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of chunks) {
    length += frameBytes(chunk, limit - length);
    parts.push(chunk);
  }
  if (!length) return;
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return parseJSON(decode(bytes));
}

export function parseJSON(data: string): unknown {
  try {
    return JSON.parse(data) as unknown;
  } catch {
    throw new Error("Invalid stream JSON");
  }
}
