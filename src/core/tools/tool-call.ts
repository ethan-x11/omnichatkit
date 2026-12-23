import type { JsonValue, OmniChatError, ToolCallRecord } from "../state/types";
import { frameBytes } from "../stream/frames";

export type ToolCallEvent =
  | { type: "input-delta"; delta: string }
  | { type: "input-end" }
  | { type: "request-approval" | "approve" | "execute"; atMs: number }
  | { type: "deny"; reason?: string }
  | { type: "cancel"; reason?: string; atMs: number }
  | { type: "success"; output: JsonValue; atMs: number }
  | { type: "failure"; error: OmniChatError; atMs: number };

type StreamingCall = Extract<ToolCallRecord, { status: "input-streaming" }>;
const argumentLimit = 1024 * 1024;

function appendInput(call: StreamingCall, delta: string): StreamingCall {
  if (typeof delta !== "string") throw new TypeError("Expected a tool argument string");
  const { argsText, argsBytes = frameBytes(argsText, argumentLimit) } = call;
  // A surrogate pair split between chunks takes four UTF-8 bytes, not two replacement characters.
  const joinedPair = /^[\uDC00-\uDFFF]/.test(delta) && /[\uD800-\uDBFF]$/.test(argsText);
  const prior = joinedPair ? argsBytes - 2 : argsBytes;
  const bytes = prior + frameBytes(delta, argumentLimit - prior);
  const next = { ...call, argsText: argsText + delta, argsBytes: bytes };
  delete next.inputError;
  return next;
}

function finishInput(call: StreamingCall): ToolCallRecord {
  const { id, messageId, toolName, requiresApproval = false, argsText } = call;
  try {
    const args = JSON.parse(argsText, (_key: string, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value)) throw new SyntaxError("Invalid number");
      return value;
    }) as JsonValue;
    if (args !== null && typeof args === "object" && !Array.isArray(args)) {
      return { id, messageId, toolName, requiresApproval, args, status: "input-available" };
    }
  } catch (error) {
    // An early end marker may arrive before the last fragment. Keep the input retryable.
    if (!(error instanceof SyntaxError || error instanceof RangeError)) throw error;
  }
  return { ...call, inputError: "invalid-arguments" };
}

function copyOutput(output: JsonValue): JsonValue {
  const serialized = JSON.stringify(output, (_key: string, value: unknown) => {
    if ((typeof value === "number" && !Number.isFinite(value)) || typeof value === "undefined") {
      throw new TypeError("Invalid JSON tool output");
    }
    return value;
  });
  return JSON.parse(serialized) as JsonValue;
}

function elapsed(call: ToolCallRecord, atMs: number) {
  if (call.startedAtMs === undefined || atMs < call.startedAtMs) throw new Error("Invalid tool execution time");
  return atMs - call.startedAtMs;
}

/** Pure transitions. The host supplies timestamps and executes only after entering executing. */
export function reduceToolCall(call: ToolCallRecord, event: ToolCallEvent): ToolCallRecord {
  if (event.type !== "input-delta" && event.type !== "input-end" && event.type !== "deny" &&
      !Number.isFinite(event.atMs)) throw new Error("Invalid tool event time");
  switch (call.status) {
    case "input-streaming":
      if (event.type === "input-delta") return appendInput(call, event.delta);
      if (event.type === "input-end") return finishInput(call);
      break;
    case "input-available":
      if (call.requiresApproval && event.type === "request-approval") return { ...call, status: "awaiting-approval" };
      if (!call.requiresApproval && event.type === "execute") return { ...call, status: "executing", startedAtMs: event.atMs };
      break;
    case "awaiting-approval":
      if (event.type === "approve") return { ...call, status: "executing", startedAtMs: event.atMs };
      if (event.type === "deny" || event.type === "cancel") {
        return { ...call, status: event.type === "deny" ? "denied" : "cancelled",
          ...(event.reason !== undefined && { reason: event.reason }) };
      }
      break;
    case "executing":
      if (event.type === "success") {
        const output = copyOutput(event.output);
        return { ...call, status: "output-available", output, durationMs: elapsed(call, event.atMs) };
      }
      if (event.type === "failure") {
        const { code, message, recoverable } = event.error;
        if (typeof code !== "string" || typeof message !== "string" || typeof recoverable !== "boolean") {
          throw new TypeError("Invalid tool error");
        }
        return { ...call, status: "output-error", error: { code, message, recoverable }, durationMs: elapsed(call, event.atMs) };
      }
      if (event.type === "cancel") {
        return { ...call, status: "cancelled", durationMs: elapsed(call, event.atMs),
          ...(event.reason !== undefined && { reason: event.reason }) };
      }
      break;
  }
  throw new Error(`Invalid tool transition from ${call.status} via ${event.type}`);
}
