import { useChatStore } from "./use-chat-store";

/** Active session calls, optionally restricted to one assistant message. */
export function useToolCalls(messageId?: string) {
  return useChatStore(state => Object.values(state.toolCallsById).filter(call =>
    (messageId === undefined || call.messageId === messageId) &&
    state.messagesById[call.messageId]?.sessionId === state.activeSessionId));
}
