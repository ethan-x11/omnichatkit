import { ArrowRight, TrainFront } from "lucide-react";
import { useState } from "react";
import { OmniChatProvider, ToolCallContainer, type ToolCallCustomizationConfig, type ToolRendererProps } from "omnichatkit";
import type { TelemetrySink, ToolCallRecord, TransportAdapter } from "omnichatkit/core";
import styles from "./tools.module.css";

const transport: TransportAdapter = { protocol: "custom", send() { throw new Error("Local preview only"); } };
const call: ToolCallRecord = {
  id: "fare", messageId: "journey", toolName: "rail:city:fare", durationMs: 340,
  status: "output-available", args: { from: "Central", to: "Harbour" }, output: "$32",
};

function Ticket({ rule, call }: { rule: string; call: ToolCallRecord }) {
  if (call.status !== "output-available") return null;
  return (
    <div className={styles.ticket}>
      <div><TrainFront size={18} aria-hidden />Selected renderer <code aria-label="Selected renderer">{rule}</code></div>
      <div>
        <strong>{String(call.args.from)} <ArrowRight size={17} aria-label="to" /> {String(call.args.to)}</strong>
        <b>{String(call.output)}</b>
      </div>
    </div>
  );
}

const wildcard = { "*": ({ call }: ToolRendererProps) => <Ticket rule="*" call={call} /> };
const prefixes = {
  ...wildcard,
  "rail:*": ({ call }: ToolRendererProps) => <Ticket rule="rail:*" call={call} />,
  "rail:city:*": ({ call }: ToolRendererProps) => <Ticket rule="rail:city:*" call={call} />,
};
const exact = { ...prefixes, "rail:city:fare": ({ call }: ToolRendererProps) => <Ticket rule="rail:city:fare" call={call} /> };
const examples = {
  Headless: { renderers: exact, renderToolCall: ({ call }) => <Ticket rule="renderToolCall" call={call} /> },
  Exact: { renderers: exact },
  Prefix: { renderers: prefixes },
  Wildcard: { renderers: wildcard },
  Slots: { slots: {
    StatusBadge: () => <span>Fare confirmed</span>,
    ArgumentViewer: ({ args }) => <div data-slot="oc-tool-section">{String(args?.from)} to {String(args?.to)}</div>,
    OutputViewer: ({ output }) => <strong className={styles.price}>{String(output)}</strong>,
  } },
  Defaults: { defaults: { defaultExpanded: false, showRawArguments: false, showExecutionDuration: false } },
  "Fail renderer": { renderers: { ...exact, "rail:city:fare": () => { throw new Error("Simulated failure"); } } },
} satisfies Record<string, ToolCallCustomizationConfig>;

export function RendererLab() {
  const [mode, setMode] = useState<keyof typeof examples>("Headless");
  const [errors, setErrors] = useState(0);
  const [telemetry] = useState<TelemetrySink>(() => ({
    startSpan: () => ({ end() { /* Only render errors are shown here. */ } }),
    recordMetric(name, value) {
      if (name === "ui.render.error_count") setErrors(previous => previous + value);
    },
  }));
  return (
    <div role="region" aria-label="Renderer priority" className={styles.priority}>
      <h2>Renderer priority</h2>
      <p>Choose the highest priority rule for <code>{call.toolName}</code>. Fail the renderer to see the default view.</p>
      <div className={styles.options}>
        {(Object.keys(examples) as (keyof typeof examples)[]).map(name => (
          <button key={name} type="button" aria-pressed={mode === name} onClick={() => { setMode(name); }}>{name}</button>
        ))}
      </div>
      <OmniChatProvider config={{ transport, telemetry }}>
        <ToolCallContainer key={mode} call={call} title="Find fares" config={examples[mode]} />
      </OmniChatProvider>
      <output>{errors} {errors === 1 ? "error" : "errors"} recorded</output>
    </div>
  );
}
