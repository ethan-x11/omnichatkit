import { ChevronRight, Sparkle } from "lucide-react";
import { Fragment, useId, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import type { ToolCallRecord } from "../../core/state/types";
import { MotionAccordion } from "../../motion/accordion";
import { ToolCallErrorBoundary } from "../provider/boundaries";
import { resolveRenderer, type ToolCallCustomizationConfig } from "./customization";
import { ResolvedCall } from "./index";
import { formatDuration } from "./names";
import { surface, type SurfaceOptions } from "./output";

export interface ToolCallGroupProps extends SurfaceOptions {
  config?: ToolCallCustomizationConfig;
  /** Supply calls in display order. */
  calls: readonly ToolCallRecord[];
  /** Whether the reply is still being written, which keeps its steps in view. Defaults to whether a call is unfinished. */
  active?: boolean | undefined;
}

const outcomes = { "output-error": "failed", denied: "denied", cancelled: "cancelled", "awaiting-approval": "awaiting approval" };

function unfinished({ status }: ToolCallRecord) {
  return status === "awaiting-approval" || !(status in outcomes || status === "output-available");
}

function summary(calls: readonly ToolCallRecord[]) {
  const running = calls.filter(call => unfinished(call) && call.status !== "awaiting-approval").length;
  const counts = [...Object.entries(outcomes).map(([status, word]) =>
    [calls.filter(call => call.status === status).length, word] as const), [running, "running"] as const];
  return [`${String(calls.length)} tool calls`, ...counts.filter(([n]) => n).map(([n, word]) => `${String(n)} ${word}`)].join(" · ");
}

/** How long at least one tool ran. Calls that overlap count once. */
function busyTime(calls: readonly ToolCallRecord[]) {
  const done = calls.filter(call => call.durationMs !== undefined);
  if (!done.length) return;
  let total = 0;
  let end = -Infinity;
  for (const { startedAtMs: start, durationMs = 0 } of done.sort((a, b) => (a.startedAtMs ?? 0) - (b.startedAtMs ?? 0))) {
    // A call without a start time is not known to overlap another.
    if (start === undefined) { total += durationMs; continue; }
    total += Math.max(0, start + durationMs - Math.max(start, end));
    end = Math.max(end, start + durationMs);
  }
  return total;
}

/** Whether someone reads past the list. Folding it would pull that text away from them. */
function readingOn(list: HTMLElement) {
  const chat = list.closest('[data-slot="oc-auto-scroll"]');
  // The jump button shows that the reader left the end, which otherwise stays in place.
  if (chat?.querySelector('[data-slot="oc-jump"]')) return true;
  const { bottom } = list.getBoundingClientRect();
  // A chat without a height of its own scrolls with the page or another part of the app.
  for (let box = (chat ?? list).parentElement; box; box = box.parentElement) {
    if (box.scrollTop > 0 && bottom < Math.max(0, box.getBoundingClientRect().top)) return true;
  }
  return false;
}

/** One call is a single line. The header joins above it when a second call follows, without remounting the first. */
function Steps({ calls, active, ...options }: ToolCallGroupProps) {
  const { defaultExpanded, activity = defaultExpanded ? "open" : "auto", showExecutionDuration = true } = options.config?.defaults ?? {};
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const many = calls.length > 1;
  const wanted = activity === "auto" ? (active ?? calls.some(unfinished)) || calls.some(call =>
    call.status === "output-error" || call.status === "awaiting-approval" ||
    (call.status === "output-available" && surface(call.output, options.resolveSurfaceId))) : activity === "open";
  const [shown, setShown] = useState(wanted);
  const [choice, setChoice] = useState<boolean>();
  const open = !many || (choice ?? shown);
  useLayoutEffect(() => {
    if (wanted || !root.current || !readingOn(root.current)) setShown(wanted);
  }, [wanted]);
  // Steps in use never fold on their own, which would also drop the keyboard focus.
  const keep = () => { setChoice(true); };
  const time = showExecutionDuration ? busyTime(calls) : undefined;
  return (
    <div ref={root} data-slot={many ? "oc-tool" : undefined}>
      {many && <button type="button" data-slot="oc-tool-header" id={id} aria-expanded={open}
        aria-controls={id + "-calls"} onClick={() => { setChoice(!open); }}>
        <span data-slot="oc-tool-icon" aria-hidden><Sparkle size={16} fill="currentColor" /></span>
        <span data-slot="oc-tool-summary">
          <strong>Activity</strong>
          {time !== undefined && <> · <span data-slot="oc-tool-duration">{formatDuration(time)}</span></>}{" "}
          <span data-slot="oc-tool-heading">
            <span aria-live="polite" aria-atomic="true">{summary(calls)}</span>
            <ChevronRight size={14} aria-hidden />
          </span>
        </span>
      </button>}
      <MotionAccordion open={open} id={id + "-calls"} role={many ? "group" : undefined}
        aria-labelledby={many ? id : undefined} onClick={keep} onFocus={keep}>
        <div data-slot={many ? "oc-tool-list" : undefined}>
          {calls.map(call => <ResolvedCall key={call.id} call={call} grouped={many ? "list" : true} {...options} />)}
        </div>
      </MotionAccordion>
    </div>
  );
}

/** A tool with its own renderer stands outside the list, so folding never hides it. */
function segments(turn: ToolCallRecord[], options: Omit<ToolCallGroupProps, "calls">): ReactElement[] {
  const parts: { calls: ToolCallRecord[]; custom?: boolean }[] = [];
  for (const call of turn) {
    const last = parts.at(-1);
    if (resolveRenderer(call.toolName, options.config ?? {})) parts.push({ calls: [call], custom: true });
    else if (last && !last.custom) last.calls.push(call);
    else parts.push({ calls: [call] });
  }
  const { active, ...rest } = options;
  return parts.flatMap(({ calls, custom }) => calls[0] ? custom
    ? <ResolvedCall key={calls[0].id} call={calls[0]} grouped {...rest} />
    : <Steps key={calls[0].id} calls={calls} active={active} {...rest} /> : []);
}

/** Show the tool calls of each assistant turn as one list of steps. */
export function ToolCallGroup({ calls, ...options }: ToolCallGroupProps) {
  const turns = new Map<string, ToolCallRecord[]>();
  for (const call of calls) {
    const turn = turns.get(call.messageId);
    if (turn) turn.push(call);
    else turns.set(call.messageId, [call]);
  }
  return [...turns].map(([id, turn]) => {
    const steps = segments(turn, options);
    const { slots, defaults = {}, tools = {} } = options.config ?? {};
    const GroupContainer = turn.length > 1 && slots?.GroupContainer;
    if (!GroupContainer) return <Fragment key={id}>{steps}</Fragment>;
    return (
      <ToolCallErrorBoundary key={id}
        fallback={<>{segments(turn, { ...options, config: { defaults, tools } })}</>}>
        <GroupContainer calls={turn}>{steps}</GroupContainer>
      </ToolCallErrorBoundary>
    );
  });
}
