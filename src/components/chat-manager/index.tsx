import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useContext, useMemo, useRef, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { useChatStore } from "../../hooks/use-chat-store";
import { AutoScroll } from "../../motion/auto-scroll";
import { BrandIcon } from "../layout-shell/heading";
import { MessageErrorBoundary } from "../provider/boundaries";
import { HITLInterruptBar } from "../tools/interrupt-bar";
import type { ChatWelcome, ComposerProps, MessageListProps, RootStyleProps } from "../customization";
import { ChatStatus, useFocusFallback } from "./accessibility";
import { Composer } from "./composer";
import { MessageItem } from "./message";
import { ChatOptionsContext, type ChatOptions } from "./options";

export { Composer, MessageItem };
export { ReasoningBlock } from "./message";

function Welcome({ className, welcome }: { className?: string | undefined; welcome?: ChatWelcome | undefined }) {
  const { icon } = useContext(ChatOptionsContext);
  const title = welcome?.title ?? "Start a conversation";
  return <div className={className} data-slot="oc-empty-chat">
    {icon && <BrandIcon>{icon}</BrandIcon>}
    {icon || welcome ? <strong>{title}</strong> : title}
    {welcome?.description && <div>{welcome.description}</div>}
  </div>;
}

function Thread({ ids, showJumpLabel, welcome, ...custom }: MessageListProps & { ids: string[] }) {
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
      <Welcome className={names.emptyState} welcome={welcome} />) : !windowed ? ids.map(row) :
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

export type ChatManagerProps = ComposerProps & MessageListProps & RootStyleProps & {
  /** Take the height of the container, which needs one of its own. The messages scroll above the message field. */
  fill?: boolean | undefined;
  /** Small print below the message field, such as a notice that AI can make mistakes. */
  disclaimer?: ReactNode;
  /** Render A2UI from a named tool's result, optionally at a JSON field or pointer. */
  a2ui?: ChatOptions["a2ui"];
  /** Set false to deliver text and reasoning together on completion. Applies from the next turn. */
  streaming?: boolean | undefined;
  /** Replace reasoningEffort in forwardedProps with provider-specific JSON fields. Return {} to omit it. */
  mapReasoning?: ChatOptions["mapReasoning"];
};

export function ChatManager({ components = {}, classNames = {}, showEditLabel = false,
  showToolCalls = true, showSurfaces, toolCallConfig, streaming, mapReasoning, a2ui, showJumpLabel, showReasoningAfterGeneration,
  welcome, assistantName, userName, assistantAvatar, userAvatar, disclaimer, fill,
  className, style, ...composer }: ChatManagerProps = {}) {
  const { ChatHeader, MessageList: List = MessageList, Composer: Input = Composer } = components;
  const options = useContext(ChatOptionsContext);
  const custom = { components, classNames };
  const focus = useFocusFallback();
  return <ChatOptionsContext value={{ ...options, streaming, mapReasoning, a2ui }}>
    <div {...focus} data-slot="oc-chat-manager" data-fill={fill || undefined}
      className={twMerge(classNames.chatManager, className) || undefined} style={style}>
      <ChatStatus />
      {ChatHeader && <ChatHeader className={classNames.chatHeader} />}
      <List {...custom} {...{ welcome, assistantName, userName, assistantAvatar, userAvatar }}
        showEditLabel={showEditLabel} showToolCalls={showToolCalls} showSurfaces={showSurfaces}
        toolCallConfig={toolCallConfig} showJumpLabel={showJumpLabel} showReasoningAfterGeneration={showReasoningAfterGeneration} />
      <HITLInterruptBar toolCallConfig={toolCallConfig} />
      <Input {...custom} {...composer} />
      {disclaimer && <div data-slot="oc-disclaimer" className={classNames.disclaimer}>{disclaimer}</div>}
    </div>
  </ChatOptionsContext>;
}
