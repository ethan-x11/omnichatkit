import { useId, useState } from "react";
import { Ban, ChevronDown, CircleAlert, CircleCheck, Clock, Shield } from "lucide-react";
import type { ToolCallRecord } from "../../core/state/types";
import { Arguments } from "./json";
import { ToolOutput, type SurfaceOptions } from "./output";

export interface ToolCallViewProps extends SurfaceOptions {
  call: ToolCallRecord;
  /** Human-readable label. Defaults to the original tool name. */
  title?: string;
  defaultExpanded?: boolean;
}

const states = {
  "input-streaming": ["Receiving", null],
  "input-available": ["Ready", Clock],
  "awaiting-approval": ["Needs approval", Shield],
  executing: ["Running", null],
  denied: ["Denied", Ban],
  cancelled: ["Cancelled", Ban],
  "output-available": ["Complete", CircleCheck],
  "output-error": ["Failed", CircleAlert],
} as const;

function View({ call, title, defaultExpanded = true, ...options }: ToolCallViewProps) {
  const [open, setOpen] = useState(defaultExpanded);
  const id = useId();
  const [status, Icon] = states[call.status];
  return (
    <div data-slot="oc-tool" data-state={call.status}>
      <button type="button" data-slot="oc-tool-header" aria-expanded={open} aria-controls={id}
        onClick={() => { setOpen(!open); }}>
        {Icon ? <Icon size={18} aria-hidden /> : <span data-slot="oc-action-spinner" aria-hidden />}
        <strong>{title ?? call.toolName}</strong>
        <span aria-live="polite">{status}</span>
        {call.durationMs !== undefined && <span data-slot="oc-tool-duration">{Math.round(call.durationMs)}ms</span>}
        <ChevronDown size={16} aria-hidden />
      </button>
      <div id={id} hidden={!open}>
        <Arguments args={call.args} text={call.status === "input-streaming" ? call.argsText : JSON.stringify(call.args)} />
        {call.status === "output-available" && <div role="region" data-slot="oc-tool-section" aria-label="Result">
          <div data-slot="oc-tool-label">Result</div>
          <ToolOutput value={call.output} {...options} />
        </div>}
        {call.status === "output-error" && <div data-slot="oc-tool-section" role="alert">{call.error.message}</div>}
        {(call.status === "denied" || call.status === "cancelled") && call.reason &&
          <div data-slot="oc-tool-section">{call.reason}</div>}
      </div>
    </div>
  );
}

/** Render one canonical tool call. Reset disclosure and payload state when its identity changes. */
export function ToolCallView(props: ToolCallViewProps) {
  return <View key={props.call.id} {...props} />;
}
