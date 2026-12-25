import { ChevronDown, Layers } from "lucide-react";
import { useId, useState } from "react";
import type { ToolCallRecord } from "../../core/state/types";
import { MotionAccordion } from "../../motion/accordion";
import { ToolCallErrorBoundary } from "../provider/boundaries";
import type { ToolCallCustomizationConfig } from "./customization";
import { ResolvedCall } from "./index";
import type { SurfaceOptions } from "./output";

export interface ToolCallGroupProps extends SurfaceOptions {
  config?: ToolCallCustomizationConfig;
  /** Supply calls in display order. Untimed calls in a turn are assumed to belong to
   * the same batch as the preceding timed call, or the first batch if none precedes them. */
  calls: readonly ToolCallRecord[];
}

function batches(turn: ToolCallRecord[]) {
  const timed = turn.filter((call): call is ToolCallRecord & { startedAtMs: number } => call.startedAtMs !== undefined)
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
  const membership = new Map<ToolCallRecord, number>();
  let end = -Infinity;
  let batch = -1;
  // A chain of overlapping executions shares a panel. Touching intervals are sequential.
  for (const call of timed) {
    const start = call.startedAtMs;
    if (start >= end) batch++;
    end = Math.max(end, start + (call.durationMs ?? Infinity));
    membership.set(call, batch);
  }
  const groups = new Map<number, ToolCallRecord[]>();
  let current = 0;
  for (const call of turn) {
    current = membership.get(call) ?? current;
    const group = groups.get(current);
    if (group) group.push(call);
    else groups.set(current, [call]);
  }
  return [...groups.values()];
}

function summary(calls: readonly ToolCallRecord[]) {
  const counts = { complete: 0, failed: 0, denied: 0, cancelled: 0, pending: 0 };
  for (const { status } of calls) {
    if (status === "output-available") counts.complete++;
    else if (status === "output-error") counts.failed++;
    else if (status === "denied" || status === "cancelled") counts[status]++;
    else counts.pending++;
  }
  const details = Object.entries(counts).filter(([, n]) => n).map(([name, n]) => `${String(n)} ${name}`);
  return { title: `${counts.pending ? "Running" : "Finished"} ${String(calls.length)} tools`, details: details.join(", ") };
}

function Group({ calls, ...options }: ToolCallGroupProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { title, details } = summary(calls);
  return (
    <div data-slot="oc-tool">
      <button type="button" data-slot="oc-tool-header" id={id} aria-expanded={open}
        aria-controls={id + "-calls"} onClick={() => { setOpen(!open); }}>
        <Layers size={18} aria-hidden />
        <strong data-slot="oc-tool-summary" aria-live="polite" aria-atomic="true">
          {title} <span>({details})</span>
        </strong>
        <ChevronDown size={16} aria-hidden />
      </button>
      <MotionAccordion open={open} id={id + "-calls"} role="group" aria-labelledby={id}>
        <div data-slot="oc-tool-list">
          {calls.map(call => <ResolvedCall key={call.id} call={call} grouped="list" {...options} />)}
        </div>
      </MotionAccordion>
    </div>
  );
}

/** Group parallel calls by assistant turn, leaving standalone calls in their normal view. */
export function ToolCallGroup({ calls, ...options }: ToolCallGroupProps) {
  const turns = new Map<string, ToolCallRecord[]>();
  for (const call of calls) {
    const turn = turns.get(call.messageId);
    if (turn) turn.push(call);
    else turns.set(call.messageId, [call]);
  }
  return [...turns.values()].flatMap(batches).map(group => {
    const first = group[0];
    if (!first) return null;
    // Sequential calls keep their own disclosures without repeating page landmarks.
    if (group.length === 1) return <ResolvedCall key={first.id} call={first} grouped
      defaultExpanded={options.config?.defaults?.defaultExpanded ?? true} {...options} />;
    const GroupContainer = options.config?.slots?.GroupContainer;
    const panel = <Group key={first.id} calls={group} {...options} />;
    if (!GroupContainer) return panel;
    const defaults = options.config?.defaults ?? {};
    return (
      <ToolCallErrorBoundary key={first.id}
        fallback={<Group calls={group} {...options} config={{ defaults }} />}>
        <GroupContainer calls={group}>{panel}</GroupContainer>
      </ToolCallErrorBoundary>
    );
  });
}
