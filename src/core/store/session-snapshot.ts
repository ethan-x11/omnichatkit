import type { SessionSnapshot } from "../sessions/types";
import { validateSnapshot } from "../sessions/export";
import type { OmniChatState } from "../state/types";
import { restoreBodies } from "./session-cache";

export function removeSession(state: OmniChatState, id: string): OmniChatState {
  if (!Object.hasOwn(state.sessionsById, id)) return state;
  const sessionsById = { ...state.sessionsById };
  const threadIndex = { ...state.threadIndex };
  const branchRoots = { ...state.branchRoots };
  const branchGraph = { ...state.branchGraph };
  const selectedChildByParent = { ...state.selectedChildByParent };
  const messagesById = { ...state.messagesById };
  const toolCallsById = { ...state.toolCallsById };
  Reflect.deleteProperty(sessionsById, id);
  Reflect.deleteProperty(threadIndex, id);
  Reflect.deleteProperty(branchRoots, id);
  for (const message of Object.values(state.messagesById)) {
    if (message.sessionId !== id) continue;
    Reflect.deleteProperty(branchGraph, message.id);
    Reflect.deleteProperty(selectedChildByParent, message.id);
    Reflect.deleteProperty(messagesById, message.id);
  }
  for (const call of Object.values(toolCallsById)) {
    if (!Object.hasOwn(messagesById, call.messageId)) Reflect.deleteProperty(toolCallsById, call.id);
  }
  return {
    ...state, sessionsById, threadIndex, branchRoots, branchGraph, selectedChildByParent, messagesById, toolCallsById,
    sessionOrder: state.sessionOrder.filter(key => key !== id),
    hydratedSessionIds: state.hydratedSessionIds.filter(key => key !== id),
    modelSwitches: state.modelSwitches.filter(marker => marker.sessionId !== id),
    pendingInterrupts: state.pendingInterrupts.filter(item => Object.hasOwn(toolCallsById, item.toolCallId)),
  };
}

/** Validate the complete forest before activating it. A snapshot can arrive in any order. */
export function loadThread(state: OmniChatState, snapshot: SessionSnapshot) {
  const id = snapshot.session.id;
  validateSnapshot(snapshot, id);
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const message of snapshot.messages) {
    if (!message.id.trim() || Object.hasOwn(state.messagesById, message.id) || children.has(message.id)) {
      throw new Error("Invalid message ID");
    }
    children.set(message.id, []);
  }
  for (const message of snapshot.messages) {
    const siblings = message.parentId === null ? roots : children.get(message.parentId);
    if (!siblings) throw new Error("Unknown session message parent");
    siblings.push(message.id);
  }
  const graph = Object.fromEntries(children);
  const queue = [...roots];
  for (const key of queue) {
    graph[key]?.forEach(child => queue.push(child));
  }
  if (queue.length !== children.size) throw new Error("Cyclic session messages");
  const messages = Object.fromEntries(snapshot.messages.map(m => [m.id, m]));
  // Reopen the branch with the newest saved turn, retaining sibling order for navigation.
  const selections = new Map<string, string>();
  let latest: typeof snapshot.messages[number] | undefined;
  for (const message of snapshot.messages) {
    if (graph[message.id]?.length) continue;
    if (!latest || message.createdAtMs > latest.createdAtMs) latest = message;
  }
  const path: string[] = [];
  while (latest) {
    path.push(latest.id);
    if (latest.parentId === null) break;
    selections.set(latest.parentId, latest.id);
    latest = messages[latest.parentId];
  }
  return restoreBodies({
    ...state,
    selectedChildByParent: { ...state.selectedChildByParent, ...Object.fromEntries(selections) },
    messagesById: { ...state.messagesById, ...messages },
    branchGraph: { ...state.branchGraph, ...graph },
    branchRoots: { ...state.branchRoots, [id]: roots },
    threadIndex: { ...state.threadIndex, [id]: path.reverse() },
  }, id, snapshot);
}
