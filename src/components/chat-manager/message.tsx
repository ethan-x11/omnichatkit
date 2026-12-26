import { Check, ChevronLeft, ChevronRight, Copy, Pencil, RefreshCw, Sparkle } from "lucide-react";
import { Suspense, useContext, useEffect, useId, useState } from "react";
import { getSiblingInfo } from "../../core/branching/branches";
import type { MessagePart } from "../../core/state/types";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { MotionAccordion } from "../../motion/accordion";
import { useOmniMotion } from "../../motion/provider";
import { Button, Textarea } from "../../ui/forms";
import { MarkdownView } from "../../ui/markdown-view";
import { A2UICanvas } from "../a2ui-canvas";
import type { MessageItemProps } from "../customization";
import { ToolCallErrorBoundary } from "../provider/boundaries";
import { ToolCallGroup } from "../tools/group";
import { formatDuration } from "../tools/names";
import { AttachmentCard } from "./attachment";
import { ChatOptionsContext } from "./options";
import { startTurn, textOf } from "./turn";

function TypingIndicator({ name }: { name: string }) {
  const { preset } = useOmniMotion();
  return <span role="status" aria-label={name + " is typing"} data-slot="oc-typing" data-motion={preset}>
    <i /><i /><i />
  </span>;
}

type Reasoning = Extract<MessagePart, { type: "reasoning" }>;

// Prefer a completed heading. For plain prose keep the latest short, readable phrase.
function thinkingLabel(text: string) {
  const tail = text.slice(-2048);
  const heading = tail.match(/\*\*[^*\n]+\*\*|^#+ [^\n]+(?=\n)/gm)?.at(-1);
  const phrase = heading ?? tail.split(/[.!?。！？\n]/).reverse().find(line => line.trim().length >= 12);
  const label = phrase?.replace(/^[\s#*•-]+|[:*\s]+$/g, "");
  if (!label) return "Thinking…";
  if (label.length <= 88) return label;
  const prefix = label.slice(0, 87);
  return prefix.slice(0, prefix.lastIndexOf(" ") > 48 ? prefix.lastIndexOf(" ") : 87) + "…";
}

export function ReasoningBlock({ part, className }: { part: Reasoning; className?: string | undefined }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return <div className={className} data-slot="oc-reasoning" data-state={part.status}>
    <Button variant="borderless" aria-controls={id} aria-expanded={expanded} onClick={() => { setExpanded(!expanded); }}>
      <Sparkle size={16} fill="currentColor" aria-hidden />
      {part.status === "thinking" ? <span data-slot="oc-thinking">{thinkingLabel(part.text)}</span> :
        part.durationMs === null ? "Thought" : "Thought for " + (part.durationMs < 1000 ? "a moment" : formatDuration(part.durationMs))}
      <ChevronRight size={14} aria-hidden />
    </Button>
    <MotionAccordion id={id} open={expanded}><div data-slot="oc-message-text">{part.text}</div></MotionAccordion>
  </div>;
}

export function MessageItem({ messageId, components = {}, classNames: names = {}, showEditLabel,
  showToolCalls = true, showSurfaces = true, toolCallConfig, showReasoningAfterGeneration = true,
  assistantName = "Assistant", userName, assistantAvatar, userAvatar }: MessageItemProps) {
  const { MessageAvatar, MessageHeader, MessageText, ToolActivity, ReasoningBlock: Reasoning = ReasoningBlock,
    Attachment = AttachmentCard, MessageActions = "div", EditButton = "button", CopyButton = "button" } = components;
  const runtime = useOmniChat();
  const options = useContext(ChatOptionsContext);
  const message = useChatStore(state => state.messagesById[messageId]);
  const siblings = useChatStore(state => state.messagesById[messageId] && getSiblingInfo(state, messageId));
  const busy = useChatStore(state => !!state.stream.activeMessageId || state.models.negotiating) || options.saving || !!options.retry;
  const pending = useChatStore(state => state.stream.activeMessageId === messageId);
  const callsByIndex = useChatStore(state => !showToolCalls ? [] : message?.parts.map(part =>
    part.type === "tool-call" ? state.toolCallsById[part.toolCallId] : undefined) ?? []);
  // null marks a cancelled edit, which returns focus to Edit.
  const [edit, setEdit] = useState<string | null>();
  const [copied, setCopied] = useState<boolean>();
  useEffect(() => {
    if (copied === undefined) return;
    const timer = setTimeout(() => { setCopied(undefined); }, 2000);
    return () => { clearTimeout(timer); };
  }, [copied]);
  if (!message || !siblings) return null;
  const { parts, role } = message;
  const user = role === "user";
  const assistant = role === "assistant";
  const text = textOf(message);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  const label = user ? userName || "You" : assistant ? assistantName : role;
  const avatar = user ? userAvatar : assistant && assistantAvatar;
  function branch(id: string | null) {
    if (id) runtime.store.dispatch({ type: "branch/switch", messageId: id });
  }
  const bubble = <div data-slot="oc-message-bubble">
    {(!user || MessageHeader || MessageAvatar || userName || avatar) && <strong className={names.messageHeader}>
      {MessageAvatar ? <MessageAvatar className={names.messageAvatar} message={message} /> :
        avatar && <span data-slot="oc-message-avatar" className={names.messageAvatar} aria-hidden>{avatar}</span>}
      {MessageHeader ? <MessageHeader message={message}>{label}</MessageHeader> : label}
    </strong>}
    {typeof edit === "string" ? <form onSubmit={event => {
      event.preventDefault();
      const value = edit.trim();
      if (busy || !value) return;
      const files = parts.filter(p => p.type === "attachment");
      startTurn(runtime, { edit: messageId, text: value, files }, options);
      setEdit(undefined);
    }}>
      <Textarea autoFocus aria-label="Edit message" value={edit} onChange={event => { setEdit(event.target.value); }}
        onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setEdit(null); } }} />
      <Button type="submit" disabled={busy || !edit.trim()}>Save and send</Button>
      <Button variant="borderless" onClick={() => { setEdit(null); }}>Cancel</Button>
    </form> : <>
      {parts.map((part, index) => {
        switch (part.type) {
          case "reasoning": return (pending || showReasoningAfterGeneration) &&
            <Reasoning className={names.reasoningBlock} key={part.id} part={part} />;
          case "text": {
            if (MessageText) return <MessageText key={part.id} className={names.messageText} message={message} part={part} />;
            const text = <div key={part.id} className={names.messageText} data-slot="oc-message-text">{part.text}</div>;
            return role === "assistant" ? <Suspense key={part.id} fallback={text}>
              <MarkdownView className={names.messageText} streaming={part.isStreaming}>{part.text}</MarkdownView>
            </Suspense> : text;
          }
          case "attachment": return <Attachment className={names.attachment} key={part.id} file={part} />;
          case "tool-call": {
            const first = callsByIndex[index];
            if (!first || callsByIndex[index - 1]) return null;
            const calls = [first];
            for (let next = index + 1; next < callsByIndex.length; next++) {
              const call = callsByIndex[next];
              if (!call) break;
              calls.push(call);
            }
            const panels = <ToolCallGroup calls={calls} active={pending} config={{
              ...(options.toolRenderers && { renderers: options.toolRenderers }), ...toolCallConfig,
            }} />;
            return ToolActivity ? <ToolCallErrorBoundary key={part.id} fallback={panels} resetKey={ToolActivity}>
              <ToolActivity message={message} calls={calls} streaming={pending} className={names.toolActivity}>
                {panels}
              </ToolActivity>
            </ToolCallErrorBoundary> : <div key={part.id} data-slot="oc-tool-activity" className={names.toolActivity}>{panels}</div>;
          }
          case "a2ui-surface": return showSurfaces && (options.canvasMode ? options.canvasMode === "inline" || options.canvasMode === "modal"
            : part.placement === "inline") && <A2UICanvas key={part.id} processor={runtime.processor}
              mode={options.canvasMode === "modal" ? "modal" : "inline"} surfaceId={part.surfaceId}
              title={options.surfaceTitle?.(part.surfaceId) ?? "Canvas"} />;
          case "error": return <div key={part.id} role="alert">{part.message}</div>;
        }
      })}
      {/* A reply can pause between its parts, for example while a tool runs. An approval waits for the user instead. */}
      {assistant && (pending ? !callsByIndex.some(call => call?.status === "awaiting-approval") && <TypingIndicator name={assistantName} /> :
        !parts.length && <div>No response</div>)}
    </>}
  </div>;
  return <article className={names.messageItem} data-slot="oc-message" data-role={role} aria-label={label}>
    {bubble}
    {edit == null && <MessageActions data-slot="oc-message-actions" className={names.messageActions}>
        {siblings.count > 1 && <>
          <Button variant="borderless" aria-label="Previous branch" disabled={busy || !siblings.previousId}
            onClick={() => { branch(siblings.previousId); }}><ChevronLeft size={16} aria-hidden /></Button>
          <span>{siblings.index + 1} / {siblings.count}</span>
          <Button variant="borderless" aria-label="Next branch" disabled={busy || !siblings.nextId}
            onClick={() => { branch(siblings.nextId); }}><ChevronRight size={16} aria-hidden /></Button>
        </>}
        {(user || assistant) && text && <Button variant="borderless" asChild>
          <CopyButton type="button" title="Copy message" aria-label={copied ? "Copied" : "Copy"} aria-live="polite"
            onClick={() => { void copy(); }}>
            {copied ? <Check size={17} aria-hidden /> : <Copy size={17} aria-hidden />}
          </CopyButton>
        </Button>}
        {user && <Button variant="borderless" asChild>
          <EditButton type="button" autoFocus={edit === null} aria-label="Edit" title={showEditLabel ? undefined : "Edit message"}
            disabled={busy} onClick={() => { setEdit(text); }}>
            <Pencil size={17} aria-hidden />{showEditLabel && "Edit"}
          </EditButton>
        </Button>}
        {assistant && <Button variant="borderless" disabled={busy} aria-label="Regenerate" title="Regenerate"
          onClick={() => { startTurn(runtime, { regenerate: messageId }, options); }}><RefreshCw size={16} aria-hidden /></Button>}
        {copied === false && <span role="alert">Copy failed</span>}
    </MessageActions>}
  </article>;
}
