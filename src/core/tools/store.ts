import { lookup } from "../state/guards";
import type { OmniChatState, ToolCallRecord } from "../state/types";
import type { TelemetrySink } from "../telemetry/sink";
import { reduceToolCall, type ToolCallEvent } from "./tool-call";

export type ToolAction =
  | { type: "tool/start"; toolCallId: string; messageId: string; toolName: string; requiresApproval?: boolean }
  | { type: "tool/transition"; toolCallId: string; event: ToolCallEvent };

export function reduceToolState(state: OmniChatState, action: ToolAction): OmniChatState {
  const { toolCallId: id } = action;
  if (action.type === "tool/start") {
    const { messageId, toolName, requiresApproval = false } = action;
    const message = lookup(state.messagesById, messageId, "message");
    if (message.role !== "assistant" || message.sessionId !== state.activeSessionId) {
      throw new Error("Tool calls require an assistant message in the active session");
    }
    if (!id.trim() || !toolName.trim() || Object.hasOwn(state.toolCallsById, id) ||
        message.parts.some(part => part.id === id)) {
      throw new Error("Expected a unique tool call ID and a non-empty tool name");
    }
    const call: ToolCallRecord = { id, messageId, toolName, requiresApproval, status: "input-streaming", argsText: "" };
    return {
      ...state,
      toolCallsById: { ...state.toolCallsById, [id]: call },
      messagesById: {
        ...state.messagesById,
        [messageId]: { ...message, parts: [...message.parts, { type: "tool-call", id, toolCallId: id }] },
      },
    };
  }

  const call = lookup(state.toolCallsById, id, "tool call");
  const next = reduceToolCall(call, action.event);
  let pendingInterrupts = state.pendingInterrupts;
  if (action.event.type === "request-approval") {
    pendingInterrupts = [...pendingInterrupts, { id, toolCallId: id, requestedAtMs: action.event.atMs }];
  } else if (call.status === "awaiting-approval") {
    pendingInterrupts = pendingInterrupts.filter(item => item.toolCallId !== id);
  }
  return { ...state, pendingInterrupts, toolCallsById: { ...state.toolCallsById, [id]: next } };
}

export function recordToolOutcome(telemetry: TelemetrySink, call: ToolCallRecord) {
  const { status, toolName: tool, durationMs } = call;
  if (status === "denied" || status === "cancelled" || status === "output-available" || status === "output-error") {
    telemetry.recordMetric("tool.status.count", 1, { tool, status });
    if (durationMs !== undefined) telemetry.recordMetric("tool.execution.duration_ms", durationMs, { tool });
  }
}
