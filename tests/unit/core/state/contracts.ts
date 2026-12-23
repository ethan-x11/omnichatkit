import type {
  CanonicalMessage, HITLInterrupt, MessagePart, OmniChatError, OmniChatState,
  SessionRecord, ToolCallRecord,
} from "../../../../src/core";

const error: OmniChatError = { code: "TIMEOUT", message: "Request timed out", recoverable: true };
const parts: MessagePart[] = [
  { type: "text", id: "p1", text: "Hello", isStreaming: false },
  { type: "reasoning", id: "p2", text: "", status: "thinking", startedAtMs: 10, durationMs: null },
  { type: "tool-call", id: "p3", toolCallId: "call" },
  { type: "a2ui-surface", id: "p4", surfaceId: "panel", placement: "docked" },
  { type: "attachment", id: "p5", name: "a.txt", mimeType: "text/plain", sizeBytes: 1 },
  { type: "error", id: "p6", ...error },
];
const session: SessionRecord = {
  id: "session", title: "Test", createdAtMs: 1, updatedAtMs: 10,
  pinned: false, archived: false, tags: [], modelId: null, modelParameters: {},
};
const message: CanonicalMessage = {
  id: "message", sessionId: session.id, parentId: null, role: "assistant", parts, createdAtMs: 10,
};
const call = { id: "call", messageId: message.id, toolName: "lookup" };
const tool: ToolCallRecord = { ...call, status: "awaiting-approval", args: { query: "book" } };
const interrupt: HITLInterrupt = { id: "approval", toolCallId: tool.id, requestedAtMs: 11 };

export const toolStates: ToolCallRecord[] = [
  { ...call, status: "input-streaming", argsText: '{"query":' },
  { ...call, status: "input-available", args: {} },
  tool,
  { ...call, status: "denied", args: {}, reason: "Declined" },
  { ...call, status: "cancelled", args: {} },
  { ...call, status: "executing", args: {} },
  { ...call, status: "output-available", args: {}, output: [{ count: 3 }] },
  { ...call, status: "output-error", args: {}, error },
];

export const state: OmniChatState = {
  instanceId: "chat", activeSessionId: session.id,
  sessionsById: { [session.id]: session }, sessionOrder: [session.id],
  hydratedSessionIds: [session.id],
  modelSwitches: [],
  messagesById: { [message.id]: message }, threadIndex: { [session.id]: [message.id] },
  branchGraph: { [message.id]: [] }, toolCallsById: { [tool.id]: tool }, pendingInterrupts: [interrupt],
  models: { registry: {}, activeModelId: null, parameters: { reasoningEffort: "high" }, negotiating: false },
  stream: { status: "streaming", activeMessageId: message.id, abortControllerId: "request", lastError: null },
  a2ui: { surfacesById: {}, activeDockedSurfaceId: null, pendingAgentCalls: {} },
};

// @ts-expect-error A surface must specify its placement.
export const missingPlacement: MessagePart = { type: "a2ui-surface", id: "p7", surfaceId: "panel" };
// @ts-expect-error Message references must point to a tool call by ID.
export const embeddedCall: MessagePart = { type: "tool-call", id: "p8", tool };
// @ts-expect-error Completed tools must carry an output.
export const incomplete: ToolCallRecord = { ...call, status: "output-available", args: {} };
// @ts-expect-error An errored tool cannot also carry a successful result.
export const mixed: ToolCallRecord = { ...call, status: "output-error", args: {}, error, output: 1 };
const prematureResult = { ...call, status: "executing" as const, args: {}, output: 1 };
// @ts-expect-error A nonterminal call cannot already carry a result.
export const premature: ToolCallRecord = prematureResult;
// @ts-expect-error The stream stores a controller ID, never a cancellation handle.
export const invalidStream: OmniChatState["stream"] = { ...state.stream, abortControllerId: { abort: () => true } };
