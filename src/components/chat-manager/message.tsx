import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Suspense, useId, useState } from "react";
import { getSiblingInfo } from "../../core/branching/branches";
import type { MessagePart } from "../../core/state/types";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { MotionAccordion } from "../../motion/accordion";
import { Button, Textarea } from "../../ui/forms";
import { MarkdownView } from "../../ui/markdown-view";
import { A2UICanvas } from "../a2ui-canvas";
import { ToolCallGroup } from "../tools/group";
import { AttachmentCard } from "./attachment";
import { startTurn, textOf } from "./turn";

type Reasoning = Extract<MessagePart, { type: "reasoning" }>;
export function ReasoningBlock({ part }: { part: Reasoning }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return <div data-slot="oc-reasoning">
    <Button variant="borderless" aria-controls={id} aria-expanded={expanded} onClick={() => { setExpanded(!expanded); }}>
      {part.status === "thinking" ? "Thinking…" : "Thought for " + ((part.durationMs ?? 0) / 1000).toFixed(1) + "s"}
      <ChevronDown size={15} aria-hidden />
    </Button>
    <MotionAccordion id={id} open={expanded}><div data-slot="oc-message-text">{part.text}</div></MotionAccordion>
  </div>;
}

export function MessageItem({ messageId }: { messageId: string }) {
  const runtime = useOmniChat();
  const message = useChatStore(state => state.messagesById[messageId]);
  const siblings = useChatStore(state => state.messagesById[messageId] && getSiblingInfo(state, messageId));
  const busy = useChatStore(state => !!state.stream.activeMessageId || state.models.negotiating);
  const pending = useChatStore(state => state.stream.activeMessageId === messageId);
  const calls = useChatStore(state => message?.parts.flatMap(part =>
    part.type === "tool-call" ? state.toolCallsById[part.toolCallId] ?? [] : []) ?? []);
  const [edit, setEdit] = useState<string>();
  if (!message || !siblings) return null;
  const { parts, role } = message;
  const user = role === "user";
  const label = user ? "You" : role === "assistant" ? "Assistant" : role;
  const group = parts.find(part => part.type === "tool-call");
  function branch(id: string | null) {
    if (id) runtime.store.dispatch({ type: "branch/switch", messageId: id });
  }
  return <article data-slot="oc-message" data-role={role} aria-label={label}>
    <strong>{label}</strong>
    {edit !== undefined ? <form onSubmit={event => {
      event.preventDefault();
      startTurn(runtime, { edit: messageId, text: edit.trim(), files: parts.filter(p => p.type === "attachment") });
      setEdit(undefined);
    }}>
      <Textarea autoFocus aria-label="Edit message" value={edit} onChange={event => { setEdit(event.target.value); }}
        onKeyDown={event => { if (event.key === "Escape") setEdit(undefined); }} />
      <Button type="submit" disabled={busy || !edit.trim()}>Save and send</Button>
      <Button variant="borderless" onClick={() => { setEdit(undefined); }}>Cancel</Button>
    </form> : <>
      {parts.map(part => {
        switch (part.type) {
          case "reasoning": return <ReasoningBlock key={part.id} part={part} />;
          case "text": return role === "assistant" ?
            <Suspense key={part.id} fallback={<div data-slot="oc-message-text">{part.text}</div>}>
              <MarkdownView streaming={part.isStreaming}>{part.text}</MarkdownView>
            </Suspense> : <div key={part.id} data-slot="oc-message-text">{part.text}</div>;
          case "attachment": return <AttachmentCard key={part.id} file={part} />;
          case "tool-call": return part === group && <ToolCallGroup key={part.id} calls={calls} />;
          case "a2ui-surface": return part.placement === "inline" &&
            <A2UICanvas key={part.id} processor={runtime.processor} surfaceId={part.surfaceId} />;
          case "error": return <div key={part.id} role="alert">{part.message}</div>;
        }
      })}
      {!parts.length && role === "assistant" && <div>{pending ? "Responding…" : "No response"}</div>}
      <div data-slot="oc-message-actions">
        {siblings.count > 1 && <>
          <Button variant="borderless" aria-label="Previous branch" disabled={busy || !siblings.previousId}
            onClick={() => { branch(siblings.previousId); }}><ChevronLeft size={16} aria-hidden /></Button>
          <span>{siblings.index + 1} / {siblings.count}</span>
          <Button variant="borderless" aria-label="Next branch" disabled={busy || !siblings.nextId}
            onClick={() => { branch(siblings.nextId); }}><ChevronRight size={16} aria-hidden /></Button>
        </>}
        {user && <Button variant="borderless" disabled={busy} onClick={() => { setEdit(textOf(message)); }}>Edit</Button>}
        {role === "assistant" && <Button variant="borderless" disabled={busy}
          onClick={() => { startTurn(runtime, { regenerate: messageId }); }}>Regenerate</Button>}
      </div>
    </>}
  </article>;
}
