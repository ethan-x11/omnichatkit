import { useId, useState } from "react";
import { Ban, ChevronDown, CircleAlert, CircleCheck, Clock, Shield } from "lucide-react";
import type { ToolCallRecord } from "../../core/state/types";
import { ToolCallErrorBoundary } from "../provider/boundaries";
import { rendererProps, resolveRenderer, type ToolCallCustomizationConfig, type ToolCallDefaults } from "./customization";
import { Arguments } from "./json";
import { ToolOutput, type SurfaceOptions } from "./output";

export interface ToolCallViewProps extends SurfaceOptions, ToolCallDefaults {
  call: ToolCallRecord;
  /** Human-readable label. Defaults to the original tool name. */
  title?: string;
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

/** A row in the list of a group has a fixed height, so its name stays on one line. */
type Grouped = boolean | "list";

/** Names such as get_weather_data have no spaces, so let a line end between their words. */
function breakable(name: string) {
  return name.replace(/[_.:]|[a-z](?=[A-Z])/g, "$&\n").split("\n").flatMap((word, i) => i ? [<wbr key={i} />, word] : word);
}

function ToolCallPanel({
  call, title, defaultExpanded = true, grouped, slots, showRawArguments = true,
  showExecutionDuration = true, maxPreviewBytes = 32 * 1024, ...options
}: ToolCallViewProps & {
  grouped?: Grouped;
  slots?: ToolCallCustomizationConfig["slots"];
}) {
  const [open, setOpen] = useState(defaultExpanded);
  const id = useId();
  const [status, Icon] = states[call.status];
  const { Header, StatusBadge, ArgumentViewer, OutputViewer, ApprovalBar } = slots ?? {};
  const props = rendererProps(call, title);
  const toggle = () => { setOpen(previous => !previous); };
  // Repeated arguments and results within a group should not become duplicate page landmarks.
  const sectionRole = grouped ? "group" : "region";
  const header = (
    <button type="button" data-slot="oc-tool-header" aria-expanded={open} aria-controls={id} onClick={toggle}>
      {Icon ? <Icon size={18} aria-hidden /> : <span data-slot="oc-action-spinner" aria-hidden />}
      <span data-slot="oc-tool-title">
        <strong title={grouped ? props.title : undefined}>{grouped === "list" ? props.title : breakable(props.title)}</strong>
        <span data-slot="oc-tool-status">
          <span aria-live="polite">{StatusBadge ? <StatusBadge {...props} label={status} /> : status}</span>
          {showExecutionDuration && call.durationMs !== undefined &&
            <span data-slot="oc-tool-duration">{Math.round(call.durationMs)}ms</span>}
        </span>
      </span>
      <ChevronDown size={16} aria-hidden />
    </button>
  );
  const argsText = !showRawArguments ? "" : call.status === "input-streaming" ? call.argsText : JSON.stringify(call.args);
  const input = <Arguments role={sectionRole} args={call.args} text={argsText} limit={maxPreviewBytes} />;
  const output = call.status === "output-available" && <ToolOutput value={call.output} {...options} />;
  return (
    <div data-slot="oc-tool" data-state={call.status}>
      {Header ? <Header {...props} expanded={open} toggle={toggle} panelId={id}>{header}</Header> : header}
      <div id={id} hidden={!open} role={grouped ? "group" : undefined} aria-label={grouped ? props.title : undefined}>
        {showRawArguments && (ArgumentViewer
          ? <ArgumentViewer {...props} argsText={argsText} maxPreviewBytes={maxPreviewBytes}>{input}</ArgumentViewer>
          : input)}
        {call.status === "awaiting-approval" && ApprovalBar && <ApprovalBar {...props} />}
        {call.status === "output-available" && <div role={sectionRole} data-slot="oc-tool-section" aria-label="Result">
          <div data-slot="oc-tool-label">Result</div>
          {OutputViewer ? <OutputViewer {...props} output={call.output}>{output}</OutputViewer> : output}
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
  return <ToolCallPanel key={props.call.id} {...props} />;
}

export interface ToolCallContainerProps extends ToolCallViewProps {
  config?: ToolCallCustomizationConfig;
}

/** A failure keeps this call on the standard view with its display defaults.
 * Change the React key to retry a repaired renderer for the same call. */
export function ToolCallContainer(props: ToolCallContainerProps) {
  return <ResolvedCall {...props} />;
}

export function ResolvedCall({ config = {}, grouped, ...props }: ToolCallContainerProps & { grouped?: Grouped }) {
  const { call, title } = props;
  const Renderer = resolveRenderer(call.toolName, config);
  const view = { defaultExpanded: !grouped, ...config.defaults, ...props };
  const fallback = grouped ? <ToolCallPanel key={call.id} {...view} grouped={grouped} /> : <ToolCallView {...view} />;
  if (!Renderer && !config.slots) return fallback;
  return (
    <ToolCallErrorBoundary key={call.id} fallback={fallback}>
      {Renderer ? <Renderer {...rendererProps(call, title)} />
        : <ToolCallPanel {...view} grouped={grouped ?? false} slots={config.slots} />}
    </ToolCallErrorBoundary>
  );
}
