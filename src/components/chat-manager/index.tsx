import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useMemo, useRef } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { AutoScroll } from "../../motion/auto-scroll";
import { MessageErrorBoundary } from "../provider/boundaries";
import { HITLInterruptBar } from "../tools/interrupt-bar";
import { Composer, type ComposerProps } from "./composer";
import { MessageItem } from "./message";

export { Composer, MessageItem };
export { ReasoningBlock } from "./message";

function Thread({ ids }: { ids: string[] }) {
  const switches = useChatStore(state => state.modelSwitches);
  const registry = useChatStore(state => state.models.registry);
  const session = useChatStore(state => state.activeSessionId);
  const markers = useMemo(() => {
    const byMessage = new Map<string, string[]>();
    for (const { sessionId, afterMessageId, to } of switches) {
      if (sessionId !== session || afterMessageId === null) continue;
      const names = byMessage.get(afterMessageId) ?? [];
      names.push(registry[to]?.displayName ?? to);
      byMessage.set(afterMessageId, names);
    }
    return byMessage;
  }, [switches, registry, session]);
  function row(id: string) {
    return <MessageErrorBoundary key={id}>
      <MessageItem messageId={id} />
      {markers.get(id)?.map((name, index) =>
        <div key={index} data-slot="oc-model-switch">Switched to {name}</div>)}
    </MessageErrorBoundary>;
  }
  const viewport = useRef<HTMLDivElement>(null);
  const windowed = ids.length > 100;
  const virtual = useVirtualizer({
    enabled: windowed, count: ids.length, overscan: 8, estimateSize: () => 128,
    getScrollElement: () => viewport.current,
    getItemKey: useCallback((index: number) => ids[index] ?? index, [ids]),
    initialRect: { width: 0, height: 480 },
  });
  return <AutoScroll aria-label="Messages" viewportRef={viewport}>
    {!ids.length ? <div data-slot="oc-empty-chat">Start a conversation</div> : !windowed ? ids.map(row) :
      <div style={{ position: "relative", height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map(item => {
          const id = ids[item.index];
          return id && <div key={id} data-index={item.index} ref={virtual.measureElement}
            style={{ position: "absolute", top: 0, width: "100%", transform: "translateY(" + String(item.start) + "px)" }}>
            {row(id)}
          </div>;
        })}
      </div>}
  </AutoScroll>;
}

export function MessageList() {
  const session = useChatStore(state => state.activeSessionId);
  const ids = useChatStore(state => session === null ? [] : state.threadIndex[session] ?? []);
  return <Thread key={session} ids={ids} />;
}

export type ChatManagerProps = ComposerProps;

export function ChatManager({ modelSelector = false }: ChatManagerProps = {}) {
  return <div data-slot="oc-chat-manager">
    <MessageList />
    <HITLInterruptBar />
    <Composer modelSelector={modelSelector} />
  </div>;
}
