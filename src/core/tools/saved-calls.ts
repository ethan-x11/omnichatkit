import type { CanonicalMessage, MessagePart, OmniChatState, ToolCallRecord } from "../state/types";

type ToolPart = Extract<MessagePart, { type: "tool-call" }>;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Only settled calls are saved, so an opened chat never shows a tool that seems to be running. */
export function validSavedCall(value: unknown): value is ToolCallRecord {
  if (!object(value) || typeof value.toolName !== "string" || !value.toolName.trim() || !object(value.args)) return false;
  switch (value.status) {
    case "input-available": case "denied": case "cancelled": return value.reason === undefined || typeof value.reason === "string";
    case "output-available": return value.output !== undefined;
    case "output-error": return object(value.error) && typeof value.error.message === "string";
    default: return false;
  }
}

/** Adds each settled tool call to its part. Storage keeps messages only, so this is where a call is saved. */
export function withToolCalls(message: CanonicalMessage, toolCallsById: OmniChatState["toolCallsById"]): CanonicalMessage {
  return { ...message, parts: message.parts.map(part => {
    const call = part.type === "tool-call" && Object.hasOwn(toolCallsById, part.toolCallId) && toolCallsById[part.toolCallId];
    return validSavedCall(call) ? { ...part, call } as ToolPart : part;
  }) };
}

/** Moves a saved call back into the store and returns its part without the copy. */
export function restoreToolCall(part: ToolPart, messageId: string, toolCallsById: OmniChatState["toolCallsById"]): ToolPart {
  const { call, ...reference } = part;
  const { toolCallId } = part;
  if (!call || (Object.hasOwn(toolCallsById, toolCallId) && toolCallsById[toolCallId]?.messageId === messageId)) return reference;
  // Agents can number their calls again in each chat or after a restart. A new call must never meet an old ID.
  const id = messageId + ":" + toolCallId;
  if (!Object.hasOwn(toolCallsById, id)) toolCallsById[id] = { ...call, id, messageId };
  return { ...reference, toolCallId: id };
}
