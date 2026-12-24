export const frameLimit = 2 * 1024 * 1024;
export const encoder = new TextEncoder();

export function sseFields(block: string) {
  const lines = block.split(/\r\n?|\n/);
  const isData = (line: string) => line === "data" || line.startsWith("data:");
  const metadata = lines.filter(line => !isData(line));
  const text = lines.filter(isData).map(line => line.slice(5).replace(/^ /, "")).join("\n");
  const eventType = metadata.filter(line => line.startsWith("event:")).at(-1)?.slice(6).trim();
  return { metadata, text, eventType };
}

// A reader belongs to one stream. Calling it without a chunk flushes the final record.
export function recordReader(sse: boolean, lines: boolean) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = "";
  let block = "";
  let size = 0;
  let afterCR = false;
  function append(bytes: Uint8Array) {
    size += bytes.length;
    if (size > frameLimit) throw new RangeError("Inference frame too large");
    pending += decoder.decode(bytes, { stream: true });
  }
  return function* read(chunk?: Uint8Array) {
    if (!chunk) {
      const tail = block + pending + decoder.decode();
      if (tail) yield tail;
      return;
    }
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
        yield sse ? block.slice(0, -1) : line;
        block = "";
        size = 0;
      }
    }
    append(chunk.subarray(start));
  };
}
