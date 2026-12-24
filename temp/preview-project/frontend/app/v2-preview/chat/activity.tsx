import { Button as BaseButton } from "@base-ui/react/button";
import { Check, ChevronDown, Clock, LoaderCircle, Search, Sparkles, TrainFront } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { ToolActivityProps, ToolCallCustomizationConfig, TransportAdapter } from "omnichatkit";
import type { NormalizedStreamEvent } from "omnichatkit/core";
import { MotionAccordion } from "omnichatkit/motion";
import { Button } from "omnichatkit/ui";
import styles from "./activity.module.css";

const steps = [
  { name: "List departures", icon: Search, output: { Services: 3, Origin: "Central" } },
  { name: "Compare journey times", icon: Clock, output: { Fastest: "Coastal Express", Departure: "09:15" } },
  {
    before: "I found three departures. The **Coastal Express** is the fastest.",
    name: "Check platform", icon: TrainFront, output: { Platform: 6, Carriage: 4 },
  },
] as const;

function duration(ms: number) {
  return ms < 1000 ? Math.round(ms) + " ms" : (ms / 1000).toFixed(1) + " s";
}

function Spinner() {
  return <LoaderCircle size={16} className={styles.spinner} aria-label="Running" />;
}

export const railTools: ToolCallCustomizationConfig = {
  defaults: { defaultExpanded: false, showRawArguments: false },
  slots: {
    Header({ call, title, expanded, toggle, panelId }) {
      const Icon = steps.find(step => step.name === title)?.icon ?? Search;
      const done = call.status === "output-available";
      return <Button asChild variant="borderless">
        <BaseButton className={styles.row} aria-controls={panelId} aria-expanded={expanded} onClick={toggle}>
          <Icon size={16} aria-hidden /><span>{title}</span><ChevronDown size={14} aria-hidden />
          <small>{call.durationMs !== undefined ? duration(call.durationMs) : ""}</small>
          {done ? <Check size={16} aria-label="Complete" /> : <Spinner />}
        </BaseButton>
      </Button>;
    },
    OutputViewer({ output, children }) {
      if (!output || typeof output !== "object" || Array.isArray(output)) return children;
      return <dl className={styles.result}>{Object.entries(output).map(([name, value]) =>
        <div key={name}><dt>{name}</dt><dd>{String(value)}</dd></div>)}</dl>;
    },
  },
};

type Timing = { start: number; modelStart?: number; end?: number };

function Activity({ calls, children, className, streaming, timing }: ToolActivityProps & { timing: Timing }) {
  const [open, setOpen] = useState(true);
  const [now, setNow] = useState(timing.start);
  const id = useId();
  const { start, modelStart, end } = timing;
  const running = streaming && !end;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [running]);
  const stopped = !streaming && !end;
  return <div className={className}>
    <div className={styles.title}>
      <Sparkles size={18} aria-hidden />
      {running && <Spinner />}
      {running ? "Preparing an answer" : stopped ? "Activity stopped" : "Activity"}
      {!stopped && <span>· {duration((end ?? now) - start)}</span>}
    </div>
    <Button asChild variant="borderless">
      <BaseButton className={styles.summary} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {calls.length} tool {calls.length === 1 ? "call" : "calls"}{modelStart && " · 1 model request"}
        <ChevronDown size={16} aria-hidden />
      </BaseButton>
    </Button>
    <MotionAccordion id={id} open={open}>
      <div className={styles.timeline} data-stopped={stopped}>
        {children}
        {modelStart && <div className={styles.row}>
          <Sparkles size={16} aria-hidden />Prepare answer
          <small>{end ? duration(end - modelStart) : stopped ? "Stopped" : "Running"}</small>
          {end ? <Check size={16} aria-label="Complete" /> : streaming && <Spinner />}
        </div>}
      </div>
    </MotionAccordion>
  </div>;
}

// Only the sample guide runs this scripted sequence. Endpoint-backed models use the original transport.
export function createRailDemo(base: TransportAdapter) {
  const timings = new Map<string, Timing>();
  const transport: TransportAdapter = {
    protocol: "custom",
    async *send(request): AsyncGenerator<NormalizedStreamEvent> {
      if (request.forwardedProps?.modelId !== "guide") {
        yield* base.send(request);
        return;
      }
      yield { type: "reasoning-delta", delta: "Comparing departure times and checking the platform." };
      await new Promise(resolve => setTimeout(resolve, 600));
      if (request.signal?.aborted) return;
      let timing: Timing = { start: Date.now() };
      timings.set(request.runId, timing);
      for (const [index, step] of steps.entries()) {
        const toolCallId = index ? request.runId + "-" + index : request.runId;
        if ("before" in step) {
          timing.end = Date.now();
          // Reuse the same text ID as the final answer to exercise interleaved providers.
          yield { type: "text-delta", partId: "reply", delta: step.before };
          await new Promise(resolve => setTimeout(resolve, 600));
          if (request.signal?.aborted) return;
          timing = { start: Date.now() };
          timings.set(toolCallId, timing);
        }
        yield { type: "tool-call", payload: { type: "input-available", toolCallId, toolName: step.name, input: {} } };
        await new Promise(resolve => setTimeout(resolve, 240));
        if (request.signal?.aborted) return;
        yield { type: "tool-call", payload: { type: "output-available", toolCallId, output: step.output } };
      }
      timing.modelStart = Date.now();
      for await (const event of base.send(request)) {
        if (event.type === "reasoning-delta") continue;
        if (event.type === "run-finished") timing.end = Date.now();
        yield event;
      }
    },
  };
  function ToolActivity(props: ToolActivityProps) {
    const timing = timings.get(props.calls[0].id);
    return timing ? <Activity {...props} timing={timing} /> : props.children;
  }
  return { transport, ToolActivity };
}
