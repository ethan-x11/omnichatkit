import { useId, useState } from "react";
import type { JsonValue } from "../../core/state/types";
import { useChatStore } from "../../hooks/use-chat-store";
import { useHITL } from "../../hooks/use-hitl";
import { Button, Input, Textarea } from "../../ui/forms";
import { ToolCallErrorBoundary } from "../provider/boundaries";
import type { ToolCallCustomizationConfig } from "./customization";
import { breakable, describeTool } from "./names";

/** Text stays as written. Quotes tell it from a number or another JSON value, and show blanks at its ends. */
function shown(value: JsonValue) {
  if (typeof value !== "string") return JSON.stringify(value, null, 2);
  if (!value || value !== value.trim()) return JSON.stringify(value);
  try {
    JSON.parse(value);
    return JSON.stringify(value);
  } catch {
    return value;
  }
}

function Review({ id, tools }: { id: string; tools?: ToolCallCustomizationConfig["tools"] }) {
  const { approve, reject, approveWithEditedArgs } = useHITL();
  const call = useChatStore(state => state.toolCallsById[id]);
  const [edit, setEdit] = useState<string>();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label = useId();
  if (call?.status !== "awaiting-approval") return null;
  const text = JSON.stringify(call.args, null, 2);
  const values = Object.entries(call.args);
  const { title, icon } = describeTool(call, tools);
  async function submit(deny: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (deny) await reject(id, reason.trim());
      else if (edit !== undefined) await approveWithEditedArgs(id, JSON.parse(edit) as unknown);
      else await approve(id);
    } catch {
      setError(!deny && edit !== undefined ? "Invalid arguments. Check the JSON and allowed values." : "Decision failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  // aria-disabled keeps focus on the pressed button, so a failed decision can be retried in place.
  return (
    <div data-slot="oc-review" role="group" aria-labelledby={label}>
      <div data-slot="oc-review-header">
        <span data-slot="oc-tool-icon" aria-hidden>{icon}</span>
        <strong id={label}>Approve “{title}”?</strong>
        {/* The user agrees to this exact tool, whatever its title says. */}
        <code data-slot="oc-tool-name">{breakable(call.toolName)}</code>
      </div>
      {edit === undefined ? <div data-slot="oc-tool-code" role="group" aria-label="Arguments" tabIndex={0}>
        {values.length ? <dl>{values.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{shown(value)}</dd></div>)}</dl>
          : "No arguments"}
      </div>
        : <Textarea aria-label="Tool arguments" rows={5} value={edit} disabled={busy}
            onChange={event => { setEdit(event.target.value); setError(""); }} />}
      <Input aria-label="Rejection reason" placeholder="Rejection reason (optional)" value={reason}
        disabled={busy} onChange={event => { setReason(event.target.value); }} />
      <div>
        {error && <div role="alert">{error}</div>}
        <Button aria-disabled={busy} onClick={() => { void submit(false); }}>{edit === undefined ? "Approve" : "Approve edits"}</Button>
        <Button variant="outline" disabled={busy} onClick={() => {
          setEdit(edit === undefined ? text : undefined); setError("");
        }}>{edit === undefined ? "Edit arguments" : "Discard edits"}</Button>
        <Button variant="outline" aria-disabled={busy} onClick={() => { void submit(true); }}>Reject</Button>
      </div>
    </div>
  );
}

export interface HITLInterruptBarProps {
  /** Its `tools` set the title and icon of each request. */
  toolCallConfig?: ToolCallCustomizationConfig | undefined;
}

/** Display pending client tool decisions for the active session. */
export function HITLInterruptBar({ toolCallConfig }: HITLInterruptBarProps = {}) {
  const { pendingInterrupts } = useHITL();
  return pendingInterrupts.map(({ id, toolCallId }) =>
    <ToolCallErrorBoundary key={id} fallback={<Review id={toolCallId} />}>
      <Review id={toolCallId} tools={toolCallConfig?.tools} />
    </ToolCallErrorBoundary>);
}
