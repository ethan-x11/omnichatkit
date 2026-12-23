import { useMemo } from "react";
import { useChatStore } from "./use-chat-store";
import { useOmniChat } from "./use-omni-chat";

/** Session metadata stays available even when the store evicts inactive message bodies. */
export function useSessions() {
  const { store } = useOmniChat();
  const { sessionOrder, sessionsById, activeSessionId } = useChatStore(state => ({
    sessionOrder: state.sessionOrder, sessionsById: state.sessionsById, activeSessionId: state.activeSessionId,
  }));
  const sessions = useMemo(() => sessionOrder.flatMap(id => sessionsById[id] ?? []), [sessionOrder, sessionsById]);
  return useMemo(() => ({
    sessions, activeSessionId,
    activeSession: activeSessionId === null ? null : sessionsById[activeSessionId] ?? null,
    selectSession: store.selectSession,
  }), [sessions, activeSessionId, sessionsById, store]);
}
