import { lookup, requireInactiveStream } from "../state/guards";
import type { CanonicalMessage, OmniChatState } from "../state/types";

/** The caller supplies identity and time. The source determines role, session and parent. */
export type BranchDraft = Pick<CanonicalMessage, "id" | "parts" | "createdAtMs" | "modelId">;

export function getActiveThread(state: OmniChatState, sessionId = state.activeSessionId): CanonicalMessage[] {
  if (sessionId === null) return [];
  return lookup(state.threadIndex, sessionId, "session").map(id => lookup(state.messagesById, id, "message"));
}

function siblings(state: OmniChatState, message: CanonicalMessage) {
  const { parentId, sessionId } = message;
  if (parentId !== null) return lookup(state.branchGraph, parentId, "parent");
  if (state.branchRoots && Object.hasOwn(state.branchRoots, sessionId)) {
    return lookup(state.branchRoots, sessionId, "roots");
  }
  return [message.id];
}

/** Zero-based position in creation order, with adjacent targets for switchBranch. */
export function getSiblingInfo(state: OmniChatState, messageId: string) {
  const ids = siblings(state, lookup(state.messagesById, messageId, "message"));
  const index = ids.indexOf(messageId);
  return { index, count: ids.length, previousId: ids[index - 1] ?? null, nextId: ids[index + 1] ?? null };
}

export function appendMessage(state: OmniChatState, message: CanonicalMessage): OmniChatState {
  return appendToThread(state, message, lookup(state.threadIndex, message.sessionId, "session"));
}

function appendToThread(state: OmniChatState, message: CanonicalMessage, thread: string[]): OmniChatState {
  const { id, sessionId, parentId, parts } = message;
  if (!id.trim() || Object.hasOwn(state.messagesById, id)) throw new Error("Invalid or duplicate message ID");
  if (parentId !== (thread.at(-1) ?? null)) throw new Error("Parent must be the current thread tip");
  const ids = new Set<string>();
  for (const part of parts) {
    if (!part.id.trim() || ids.has(part.id)) throw new Error("Invalid or duplicate part ID");
    ids.add(part.id);
  }
  return {
    ...state,
    messagesById: {
      ...state.messagesById,
      [id]: { ...message, parts: parts.map(part => ({ ...part })) },
    },
    threadIndex: { ...state.threadIndex, [sessionId]: [...thread, id] },
    branchGraph: {
      ...state.branchGraph,
      ...(parentId !== null && { [parentId]: [...lookup(state.branchGraph, parentId, "parent"), id] }),
      [id]: [],
    },
  };
}

function activeMessage(state: OmniChatState, messageId: string) {
  requireInactiveStream(state);
  const message = lookup(state.messagesById, messageId, "message");
  if (message.sessionId !== state.activeSessionId) throw new Error("Message must belong to the active session");
  return { message, thread: lookup(state.threadIndex, message.sessionId, "session") };
}

function fork(state: OmniChatState, messageId: string, draft: BranchDraft, role: "user" | "assistant") {
  const { message, thread } = activeMessage(state, messageId);
  if (message.role !== role) throw new Error(`Expected a ${role} message`);
  const index = thread.indexOf(messageId);
  if (index < 0) throw new Error("Message must be on the active thread");
  const { sessionId, parentId } = message;
  const next = appendToThread(state, { ...draft, sessionId, parentId, role }, thread.slice(0, index));
  if (parentId === null) {
    return { ...next, branchRoots: { ...state.branchRoots, [sessionId]: [...siblings(state, message), draft.id] } };
  }
  return { ...next, selectedChildByParent: { ...state.selectedChildByParent, [parentId]: draft.id } };
}

export function editMessage(state: OmniChatState, messageId: string, draft: BranchDraft): OmniChatState {
  return fork(state, messageId, draft, "user");
}

/** Seed a fresh reply, optionally with an empty streaming text part. */
export function regenerateFrom(state: OmniChatState, messageId: string, draft: BranchDraft): OmniChatState {
  return fork(state, messageId, draft, "assistant");
}

/** Select a sibling by ID and restore its most recently selected descendants. */
export function switchBranch(state: OmniChatState, messageId: string): OmniChatState {
  const { message, thread } = activeMessage(state, messageId);
  const { sessionId, parentId } = message;
  const index = parentId === null ? 0 : thread.indexOf(parentId) + 1;
  if (parentId !== null && !index) throw new Error("Parent must be on the active thread");
  if (thread[index] === messageId) return state;

  const path = thread.slice(0, index);
  let expectedParent = parentId;
  let current: string | undefined = messageId;
  while (current !== undefined) {
    const node = lookup(state.messagesById, current, "message");
    if (node.parentId !== expectedParent || node.sessionId !== sessionId) throw new Error("Invalid branch graph");
    path.push(current);
    expectedParent = current;
    const children: string[] = lookup(state.branchGraph, current, "message");
    const selected: string | undefined = state.selectedChildByParent?.[current];
    current = children.find(id => id === selected) ?? children[0];
  }
  return {
    ...state,
    threadIndex: { ...state.threadIndex, [sessionId]: path },
    ...(parentId !== null && {
      selectedChildByParent: { ...state.selectedChildByParent, [parentId]: messageId },
    }),
  };
}
