import { validateAgentToRenderer } from "../a2ui/schemas/generated/validators";
import type { JsonValue } from "../core/state/types";
import type { NormalizedStreamEvent } from "../core/stream/frames";
import { fields, identifier, string } from "./classic-schema";
import { decode, parseJSON } from "./sse";

type Frame = Record<string, JsonValue>;

function tool(type: string, data: Frame): NormalizedStreamEvent {
  const { toolCallId, toolName, inputTextDelta, ...rest } = data;
  if (type === "approval-response") {
    return { type: "tool-call", payload: { ...rest, type, approvalId: identifier(data.approvalId) } };
  }
  const id = identifier(toolCallId);
  if (type === "input-start") {
    return { type: "tool-call", payload: { type: "start", toolCallId: id, toolName: identifier(toolName) } };
  }
  if (type === "input-delta") {
    return { type: "tool-call", payload: { type, toolCallId: id, delta: string(inputTextDelta) } };
  }
  if (type === "input-available" && data.input === undefined) throw new Error("Missing Classic tool input");
  if (type === "output-available" && data.output === undefined) throw new Error("Missing Classic tool output");
  return { type: "tool-call", payload: {
    ...rest, type, toolCallId: id, ...(toolName !== undefined && { toolName: identifier(toolName) }),
  } };
}

function finish(reason: unknown): NormalizedStreamEvent {
  return reason === "error" ? { type: "error", payload: { code: "STREAM_ERROR" } } : { type: "run-finished" };
}

export function uiFrame(value: unknown): NormalizedStreamEvent[] {
  const frame = fields(value);
  const type = identifier(frame.type);
  switch (type) {
    case "text-delta": return [{ type, partId: identifier(frame.id), delta: string(frame.delta) }];
    case "reasoning-delta": return [{ type, delta: string(frame.delta) }];
    case "finish": return [finish(frame.finishReason)];
    case "abort": return [{ type: "error", payload: { code: "ABORTED" } }];
    case "error": return [{ type: "error", payload: { message: string(frame.errorText) } }];
    case "data-a2ui": {
      const messages = Array.isArray(frame.data) ? frame.data : [frame.data];
      return messages.map(payload => {
        if (payload === undefined || !validateAgentToRenderer(payload)) throw new Error("Invalid Classic A2UI message");
        return { type: "a2ui", payload };
      });
    }
    default:
      if (type.startsWith("tool-")) return [tool(type.slice(5), frame)];
      if (type.startsWith("data-")) return [{ type: "state-delta", payload: frame }];
      return [];
  }
}

function dataFrame(line: string, partId: string): NormalizedStreamEvent[] {
  if (line[1] !== ":") throw new Error("Invalid Classic data frame");
  const value = parseJSON(line.slice(2));
  switch (line[0]) {
    case "0": return [{ type: "text-delta", partId, delta: string(value) }];
    case "g": return [{ type: "reasoning-delta", delta: string(value) }];
    case "3": return [{ type: "error", payload: { message: string(value) } }];
    case "2":
    case "8":
      if (!Array.isArray(value)) throw new Error("Invalid Classic data array");
      return [{ type: "state-delta", payload: value as JsonValue[] }];
    case "b": return [tool("input-start", fields(value))];
    case "c": {
      const { toolCallId, argsTextDelta } = fields(value);
      return [tool("input-delta", { toolCallId: identifier(toolCallId), inputTextDelta: string(argsTextDelta) })];
    }
    case "9": {
      const { toolCallId, toolName, args } = fields(value);
      return [tool("input-available", { toolCallId: identifier(toolCallId), toolName: identifier(toolName), input: fields(args) })];
    }
    case "a": {
      const { toolCallId, result } = fields(value);
      if (result === undefined) throw new Error("Missing Classic tool result");
      return [tool("output-available", { toolCallId: identifier(toolCallId), output: result })];
    }
    case "d": return [finish(fields(value).finishReason)];
    default: return [];
  }
}

/** Legacy AI SDK Data Stream frames are newline-delimited, including across UTF-8 byte splits. */
export async function* dataFrames(chunks: AsyncIterable<Uint8Array>, limit: number, partId: string) {
  let line = new Uint8Array(Math.min(4096, limit));
  let length = 0;
  for await (const chunk of chunks) {
    for (const byte of chunk) {
      if (byte === 10 || byte === 13) {
        if (length) yield* dataFrame(decode(line.subarray(0, length)), partId);
        length = 0;
        continue;
      }
      if (length === limit) throw new RangeError("Stream frame exceeds maxFrameBytes");
      if (length === line.length) {
        const next = new Uint8Array(Math.min(limit, length * 2));
        next.set(line);
        line = next;
      }
      line[length++] = byte;
    }
  }
  if (length) yield* dataFrame(decode(line.subarray(0, length)), partId);
}
