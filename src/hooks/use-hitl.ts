import { useChatStore } from "./use-chat-store";
import { useToolRuntime } from "./use-tool-action";

/** Decisions reject on invalid edits, stale IDs or a concurrent decision. */
export function useHITL() {
  const runtime = useToolRuntime();
  const pendingInterrupts = useChatStore(state => state.pendingInterrupts.filter(item => {
    const call = state.toolCallsById[item.toolCallId];
    return call && state.messagesById[call.messageId]?.sessionId === state.activeSessionId;
  }));
  return {
    pendingInterrupts,
    approve: (id: string) => runtime.decide(id, { type: "approve" }),
    reject: (id: string, reason: string) => runtime.decide(id, { type: "reject", reason }),
    approveWithEditedArgs: (id: string, args: unknown) => runtime.decide(id, { type: "edit-args", args }),
  };
}

export const useInterrupts = useHITL;
