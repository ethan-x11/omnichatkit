import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useContext, useMemo, useRef } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { AutoScroll } from "../../motion/auto-scroll";
import { MessageErrorBoundary } from "../provider/boundaries";
import { HITLInterruptBar } from "../tools/interrupt-bar";
import type { ComposerProps, MessageListProps } from "../customization";
import { ChatStatus, useFocusFallback } from "./accessibility";
import { Composer } from "./composer";
import { MessageItem } from "./message";
import { ChatOptionsContext, type ChatOptions } from "./options";

export { Composer, MessageItem };
export { ReasoningBlock } from "./message";

function Thread({ ids, showJumpLabel, ...custom }: MessageListProps & { ids: string[] }) {
  const { title } = useContext(ChatOptionsContext);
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
    // TanStack adds the overscan on each side of the visible range.
    enabled: windowed, count: ids.length, overscan: 4, estimateSize: () => 128,
    getScrollElement: () => viewport.current,
    getItemKey: useCallback((index: number) => ids[index] ?? index, [ids]),
    initialRect: { width: 0, height: 480 },
  });
  return <AutoScroll className={names.messageList} aria-label={title ? title + " messages" : "Messages"}
    viewportRef={viewport} showJumpLabel={showJumpLabel}>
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

export type ChatManagerProps = ComposerProps & MessageListProps & {
  /** Render A2UI from a named tool's result, optionally at a JSON field or pointer. */
  a2ui?: ChatOptions["a2ui"];
  /** Set false to deliver text and reasoning together on completion. Applies from the next turn. */
  streaming?: boolean | undefined;
  /** Replace reasoningEffort in forwardedProps with provider-specific JSON fields. Return {} to omit it. */
  mapReasoning?: ChatOptions["mapReasoning"];
};

export function ChatManager({ components = {}, classNames = {}, showEditLabel = false,
  showToolCalls = true, toolCallConfig, streaming, mapReasoning, a2ui, showJumpLabel, showReasoningAfterGeneration, ...composer }: ChatManagerProps = {}) {
  const { ChatHeader, MessageList: List = MessageList, Composer: Input = Composer } = components;
  const options = useContext(ChatOptionsContext);
  const custom = { components, classNames };
  const focus = useFocusFallback();
  return <ChatOptionsContext value={{ ...options, streaming, mapReasoning, a2ui }}>
    <div {...focus} data-slot="oc-chat-manager" className={classNames.chatManager}>
      <ChatStatus />
      {ChatHeader && <ChatHeader className={classNames.chatHeader} />}
      <List {...custom} showEditLabel={showEditLabel} showToolCalls={showToolCalls}
        toolCallConfig={toolCallConfig} showJumpLabel={showJumpLabel} showReasoningAfterGeneration={showReasoningAfterGeneration} />
      <HITLInterruptBar />
      <Input {...custom} {...composer} />
    </div>
  </ChatOptionsContext>;
}
