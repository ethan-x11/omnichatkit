import { useSyncExternalStore } from "react";
import { useShallow } from "zustand/react/shallow";
import type { OmniChatState } from "../core/state/types";
import { useOmniChat } from "./use-omni-chat";

/** Select immutable slices. Shallowly equal records and arrays retain their previous identity. */
export function useChatStore<T>(selector: (state: OmniChatState) => T): T {
  const { store } = useOmniChat();
  const select = useShallow(selector);
  const read = () => select(store.getState());
  return useSyncExternalStore(store.subscribe, read, read);
}
