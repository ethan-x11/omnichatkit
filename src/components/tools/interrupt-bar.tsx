import { useId, useState } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { useHITL } from "../../hooks/use-hitl";
import { Button, Input, Textarea } from "../../ui/forms";

function Review({ id }: { id: string }) {
  const { approve, reject, approveWithEditedArgs } = useHITL();
  const call = useChatStore(state => state.toolCallsById[id]);
  const [edit, setEdit] = useState<string>();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label = useId();
  if (call?.status !== "awaiting-approval") return null;
  const text = JSON.stringify(call.args, null, 2);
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
      <strong id={label}>Approve {call.toolName}?</strong>
      {edit === undefined ? <pre data-slot="oc-tool-code" tabIndex={0}>{text}</pre>
        : <Textarea aria-label="Tool arguments" rows={5} value={edit} disabled={busy}
            onChange={event => { setEdit(event.target.value); setError(""); }} />}
      <Input aria-label="Rejection reason" placeholder="Rejection reason (optional)" value={reason}
        disabled={busy} onChange={event => { setReason(event.target.value); }} />
      {error && <div role="alert">{error}</div>}
      <div>
        <Button aria-disabled={busy} onClick={() => { void submit(false); }}>{edit === undefined ? "Approve" : "Approve edits"}</Button>
        <Button variant="outline" disabled={busy} onClick={() => {
          setEdit(edit === undefined ? text : undefined); setError("");
        }}>{edit === undefined ? "Edit arguments" : "Discard edits"}</Button>
        <Button variant="outline" aria-disabled={busy} onClick={() => { void submit(true); }}>Reject</Button>
      </div>
    </div>
  );
}

/** Display pending client tool decisions for the active session. */
export function HITLInterruptBar() {
  const { pendingInterrupts } = useHITL();
  return pendingInterrupts.map(item => <Review key={item.id} id={item.toolCallId} />);
}
