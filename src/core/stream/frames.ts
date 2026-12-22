import type { JsonValue } from "../state/types";

export interface TextDelta {
  type: "text-delta";
  partId: string;
  delta: string;
  /** Provider token count for this delta, when available. */
  tokenCount?: number;
}

export type NormalizedStreamEvent =
  | TextDelta
  | { type: "reasoning-delta"; delta: string }
  | { type: "tool-call" | "state-delta" | "a2ui" | "error"; payload: JsonValue }
  | { type: "run-started" | "run-finished" };

function tooLarge(): never {
  throw new RangeError("Stream frame exceeds maxFrameBytes");
}

/** Count UTF-8 bytes without allocating an encoded copy of an untrusted line. */
export function frameBytes(frame: string | Uint8Array, limit: number): number {
  if (frame.length > limit) tooLarge();
  if (typeof frame !== "string") return frame.byteLength;
  let bytes = 0;
  for (const char of frame) {
    const unit = char.charCodeAt(0);
    bytes += char.length === 2 ? 4 : unit < 128 ? 1 : unit < 2048 ? 2 : 3;
    if (bytes > limit) tooLarge();
  }
  return bytes;
}

export function eventBytes(event: NormalizedStreamEvent, limit: number) {
  switch (event.type) {
    case "text-delta":
      if (typeof event.partId !== "string" || !event.partId.trim() || typeof event.delta !== "string" ||
          (event.tokenCount !== undefined && (!Number.isSafeInteger(event.tokenCount) || event.tokenCount < 0))) {
        throw new TypeError("Invalid text delta");
      }
      if (event.delta.length > limit || event.partId.length > limit) tooLarge();
      break;
    case "reasoning-delta":
      if (typeof event.delta !== "string") throw new TypeError("Invalid reasoning delta");
      if (event.delta.length > limit) tooLarge();
      break;
    case "tool-call":
    case "state-delta":
    case "a2ui":
    case "error":
      if (typeof event.payload === "undefined") throw new TypeError("Invalid stream payload");
      return payloadBytes(event, limit);
    case "run-started":
    case "run-finished":
      break;
    default:
      throw new TypeError("Invalid stream event");
  }
  return frameBytes(JSON.stringify(event), limit);
}

// Reject large nested strings and arrays during serialization, before allocating
// the complete JSON representation. The final UTF-8 check includes escaping.
function payloadBytes(event: NormalizedStreamEvent, limit: number) {
  let remaining = limit;
  const json = JSON.stringify(event, function (this: unknown, key, value: unknown) {
    remaining -= (Array.isArray(this) ? 0 : key.length) + (typeof value === "string" ? value.length : 1);
    if (remaining < 0) tooLarge();
    return value;
  });
  return frameBytes(json, limit);
}
