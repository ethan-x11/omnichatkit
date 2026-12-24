import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { useHITL } from "../../hooks/use-hitl";

/** Move focus to the composer when the focused chat control is removed or disabled, instead of losing it to the page. */
export function useFocusFallback() {
  const ref = useRef<HTMLDivElement>(null);
  const focused = useRef<Element>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const observer = new MutationObserver(() => {
      const node = focused.current;
      if (!node || (node.isConnected && !node.matches(":disabled"))) return;
      focused.current = null;
      // A control that restores its own focus has already done so by now.
      if ([null, node, document.body].includes(document.activeElement))
        root.querySelector<HTMLElement>('[data-slot="oc-composer"] textarea')?.focus();
    });
    observer.observe(root, { subtree: true, childList: true, attributeFilter: ["disabled"] });
    return () => { observer.disconnect(); };
  }, []);
  return {
    ref,
    // Pointer users keep their place: moving them would open a touch keyboard.
    onFocus: ({ target }: FocusEvent) => { focused.current = target.matches(":focus-visible") ? target : null; },
    onKeyDown: ({ target }: KeyboardEvent) => { focused.current = target as Element; },
    // React mutes events while it commits, so this only runs when the user moves away.
    onBlur: () => { focused.current = null; },
  };
}

/** Streamed text is too noisy to read aloud. Announce only the outcome; the composer alert reports failures. */
export function ChatStatus() {
  const session = useChatStore(state => state.activeSessionId);
  const streaming = useChatStore(state => !!state.stream.activeMessageId);
  const failed = useChatStore(state => !!state.stream.lastError);
  const waiting = !!useHITL().pendingInterrupts.length;
  const [replied, setReplied] = useState<string | null>();
  const next = streaming ? session : waiting ? undefined : replied;
  if (next !== replied) setReplied(next);
  return <span data-slot="oc-chat-status" aria-live="polite">
    {waiting ? "Approval needed" : !streaming && !failed && session && next === session && "Reply finished"}
  </span>;
}
