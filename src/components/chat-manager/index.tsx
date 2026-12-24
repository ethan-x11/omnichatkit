import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useMemo, useRef } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { AutoScroll } from "../../motion/auto-scroll";
import { MessageErrorBoundary } from "../provider/boundaries";
import { HITLInterruptBar } from "../tools/interrupt-bar";
import type { ComposerProps, MessageListProps } from "../customization";
import { Composer } from "./composer";
import { MessageItem } from "./message";

export { Composer, MessageItem };
export { ReasoningBlock } from "./message";

function Thread({ ids, ...custom }: MessageListProps & { ids: string[] }) {
  const { MessageItem: Item = MessageItem, EmptyState } = custom.components ?? {};
  const names = custom.classNames ?? {};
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
    return <MessageErrorBoundary key={id} resetKey={custom.components}>
      <Item messageId={id} {...custom} />
      {markers.get(id)?.map((name, index) =>
        <div key={index} data-slot="oc-model-switch" className={names.modelSwitch}>Switched to {name}</div>)}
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
  return <AutoScroll className={names.messageList} aria-label="Messages" viewportRef={viewport}>
    {!ids.length ? (EmptyState ? <EmptyState className={names.emptyState} /> :
      <div className={names.emptyState} data-slot="oc-empty-chat">Start a conversation</div>) : !windowed ? ids.map(row) :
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

export function MessageList(custom: MessageListProps = {}) {
  const session = useChatStore(state => state.activeSessionId);
  const ids = useChatStore(state => session === null ? [] : state.threadIndex[session] ?? []);
  return <Thread {...custom} key={session} ids={ids} />;
}

export type ChatManagerProps = ComposerProps & MessageListProps;

export function ChatManager({ components = {}, classNames = {}, showEditLabel = false,
  showToolCalls = true, toolCallConfig, ...composer }: ChatManagerProps = {}) {
  const { ChatHeader, MessageList: List = MessageList, Composer: Input = Composer } = components;
  return <div data-slot="oc-chat-manager" className={classNames.chatManager}>
    {ChatHeader && <ChatHeader className={classNames.chatHeader} />}
    <List components={components} classNames={classNames} showEditLabel={showEditLabel}
      showToolCalls={showToolCalls} toolCallConfig={toolCallConfig} />
    <HITLInterruptBar />
    <Input components={components} classNames={classNames} {...composer} />
  </div>;
}
