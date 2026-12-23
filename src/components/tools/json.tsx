import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { JsonValue } from "../../core/state/types";

export function JsonTree({ value, name }: { value: JsonValue; name?: string }) {
  const [open, setOpen] = useState(name === undefined);
  const label = name === undefined ? null : <span data-token="key">{JSON.stringify(name)}: </span>;
  if (value === null || typeof value !== "object") {
    return <div>{label}<span data-token={value === null ? "null" : typeof value}>{JSON.stringify(value)}</span></div>;
  }
  const array = Array.isArray(value);
  const keys = Object.keys(value);
  const count = keys.length;
  return (
    <div>
      <button type="button" data-slot="oc-json-toggle" aria-expanded={open} onClick={() => { setOpen(!open); }}>
        <ChevronRight size={14} aria-hidden />
        {label}{array ? "[" : "{"} {count} {count === 1 ? "item" : "items"} {array ? "]" : "}"}
      </button>
      {open && <div data-slot="oc-json-children">
        {keys.map(key => <JsonTree key={key} name={key} value={(array ? value[Number(key)] : value[key]) ?? null} />)}
      </div>}
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [status, setStatus] = useState<{ text: string; label: string }>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus({ text, label: "Copied" });
    } catch {
      setStatus({ text, label: "Copy failed. Retry" });
    }
  }
  return <button type="button" data-slot="oc-tool-action" aria-label="Copy arguments" aria-live="polite"
    onClick={() => { void copy(); }}>{status?.text === text ? status.label : "Copy"}</button>;
}

export function Arguments({ args, text, role, limit }: {
  args: JsonValue | undefined; text: string; role: "region" | "group"; limit: number;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError("maxPreviewBytes must be a non-negative integer");
  const bytes = new TextEncoder().encode(text);
  const truncated = !expanded && bytes.length > limit;
  // Streaming decode withholds any incomplete UTF-8 character at the cut.
  const preview = truncated
    ? new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes.subarray(0, limit), { stream: true })
    : text;
  return (
    <div role={role} aria-label="Arguments" data-slot="oc-tool-section">
      <div data-slot="oc-tool-label">Arguments<Copy text={text} /></div>
      <div data-slot="oc-tool-code" tabIndex={truncated || args === undefined ? 0 : undefined}>
        {truncated || args === undefined ? <pre>{preview}</pre> : <JsonTree value={args} />}
      </div>
      {truncated && <button type="button" data-slot="oc-tool-action" onClick={() => { setExpanded(true); }}>
        Expand full payload ({Math.ceil(bytes.length / 1024)} KB)
      </button>}
    </div>
  );
}
