import { lookup } from "../state/guards";
import type { CanonicalMessage, MessagePart, OmniChatState, SurfaceState } from "../state/types";
import { restoreToolCall, validSavedCall } from "../tools/saved-calls";

export interface SessionHydrationPayload {
  /** All messages in this session, including inactive branches, in any order. */
  messages: readonly CanonicalMessage[];
  /** The A2UI surfaces of this session as they were left. The provider draws them before the messages appear. */
  surfaces?: readonly SurfaceState[];
}

const sessionCapacity = 5;

export function isEvicted(state: OmniChatState, sessionId: string) {
  return lookup(state.threadIndex, sessionId, "session").length > 0 && !state.hydratedSessionIds.includes(sessionId);
}

export function requireHydrated(state: OmniChatState, sessionId: string) {
  if (isEvicted(state, sessionId)) throw new Error("Use selectSession to reload evicted messages first");
}

/** Track populated sessions only. A background append must never evict the active thread. */
export function touchSession(state: OmniChatState, sessionId: string): OmniChatState {
  const recent = state.hydratedSessionIds;
  if (recent[0] === sessionId || !lookup(state.threadIndex, sessionId, "session").length) return state;
  const ids = [sessionId, ...recent.filter(id => id !== sessionId)];
  if (ids.length <= sessionCapacity) return { ...state, hydratedSessionIds: ids };

  const victim = ids.at(-1) === state.activeSessionId ? ids.at(-2) : ids.at(-1);
  const messagesById = { ...state.messagesById };
  for (const message of Object.values(messagesById)) {
    if (message.sessionId === victim) messagesById[message.id] = { ...message, parts: [] };
  }
  return { ...state, messagesById, hydratedSessionIds: ids.filter(id => id !== victim) };
}

export function validPart(part: MessagePart): boolean {
  switch (part.type) {
    case "text":
      return typeof part.text === "string" && typeof part.isStreaming === "boolean";
    case "reasoning":
      return typeof part.text === "string" && ["thinking", "complete"].includes(part.status)
        && Number.isFinite(part.startedAtMs) && (part.durationMs === null || Number.isFinite(part.durationMs));
    case "tool-call":
      return typeof part.toolCallId === "string" && (part.call === undefined || validSavedCall(part.call));
    case "a2ui-surface":
      return typeof part.surfaceId === "string" && ["inline", "docked"].includes(part.placement);
    case "attachment":
      return typeof part.name === "string" && typeof part.mimeType === "string" && Number.isFinite(part.sizeBytes)
        && (part.url === undefined || typeof part.url === "string");
    case "error":
      return typeof part.code === "string" && typeof part.message === "string" && typeof part.recoverable === "boolean";
    default:
      return false;
  }
}

/** Keep local branch selections and metadata authoritative. Validate before publishing any body. */
export function restoreBodies(state: OmniChatState, sessionId: string, payload: SessionHydrationPayload | null) {
  if (!payload || !Array.isArray(payload.messages)) throw new Error("Missing session messages");
  const messages: readonly CanonicalMessage[] = payload.messages;
  const pending = new Map(Object.values(state.messagesById)
    .filter(message => message.sessionId === sessionId).map(message => [message.id, message]));
  const messagesById = { ...state.messagesById };
  const toolCallsById = { ...state.toolCallsById };
  for (const message of messages) {
    const header = pending.get(message.id);
    if (!header || message.sessionId !== sessionId || message.parentId !== header.parentId ||
        message.role !== header.role || !Array.isArray(message.parts)) {
      throw new Error("Unexpected session message");
    }
    pending.delete(message.id);
    const ids = new Set<string>();
    const parts = message.parts.map((part: MessagePart) => {
      if (typeof part.id !== "string" || !part.id.trim() || ids.has(part.id) || !validPart(part)) {
        throw new Error("Invalid session message part");
      }
      ids.add(part.id);
      return part.type === "tool-call" ? restoreToolCall(part, message.id, toolCallsById) : { ...part };
    });
    messagesById[message.id] = { ...header, parts };
  }
  if (pending.size) throw new Error("Incomplete session messages");
  return { ...state, messagesById, toolCallsById };
}
