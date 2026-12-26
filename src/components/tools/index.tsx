import { useId, useState } from "react";
import { Ban, Check, ChevronRight, CircleAlert, Clock, Shield } from "lucide-react";
import type { ToolCallRecord } from "../../core/state/types";
import { ToolCallErrorBoundary } from "../provider/boundaries";
import { rendererProps, resolveRenderer, type ToolCallCustomizationConfig, type ToolCallDefaults } from "./customization";
import { Arguments } from "./json";
import { breakable, customDisplay, describeTool, formatDuration } from "./names";
import { surface, ToolOutput, type SurfaceOptions } from "./output";

export interface ToolCallViewProps extends SurfaceOptions, ToolCallDefaults {
  call: ToolCallRecord;
  /** Defaults to a readable form of the tool name. */
  title?: string;
}

const states = {
  "input-streaming": ["Receiving", null],
  "input-available": ["Ready", Clock],
  "awaiting-approval": ["Needs approval", Shield],
  executing: ["Running", null],
  denied: ["Denied", Ban],
  cancelled: ["Cancelled", Ban],
  "output-available": ["Complete", Check],
  "output-error": ["Failed", CircleAlert],
} as const;

/** "list" marks one of several steps, whose header announces their progress. */
type Grouped = boolean | "list";

function ToolCallPanel({
  call, title: label, defaultExpanded = true, grouped, slots, tools, showRawArguments = true,
  showExecutionDuration = true, maxPreviewBytes = 32 * 1024, ...options
}: ToolCallViewProps & {
  grouped?: Grouped;
  slots?: ToolCallCustomizationConfig["slots"];
  tools?: ToolCallCustomizationConfig["tools"];
}) {
  const [choice, setChoice] = useState<boolean>();
  const id = useId();
  const [status, Icon] = states[call.status];
  const { Header, StatusBadge, ArgumentViewer, OutputViewer, ApprovalBar } = slots ?? {};
  // Neither an interface nor an approval may wait behind a closed step.
  const open = choice ?? (defaultExpanded || (call.status === "output-available" ? !!surface(call.output, options.resolveSurfaceId)
    : call.status === "awaiting-approval" && !!ApprovalBar));
  const { title, source, icon } = describeTool(call, tools, label);
  const props = rendererProps(call, title);
  const toggle = () => { setChoice(!open); };
  // Repeated arguments and results within a group should not become duplicate page landmarks.
  const sectionRole = grouped ? "group" : "region";
  const header = (
    <button type="button" data-slot="oc-tool-header" aria-expanded={open} aria-controls={id} onClick={toggle}>
      <span data-slot="oc-tool-icon" aria-hidden>{icon}</span>
      <span data-slot="oc-tool-title">
        <span data-slot="oc-tool-heading">
          <strong>{title}</strong>
          {source && <> <small>{source}</small></>}
          <ChevronRight size={14} aria-hidden />
        </span>{" "}
        <span data-slot="oc-tool-status">
          {showExecutionDuration && call.durationMs !== undefined &&
            <><span data-slot="oc-tool-duration">{formatDuration(call.durationMs)}</span>{" "}</>}
          <span aria-live={grouped === "list" ? undefined : "polite"}>
            {StatusBadge ? <StatusBadge {...props} label={status} /> : <>
              {Icon ? <Icon size={16} aria-hidden /> : <span data-slot="oc-action-spinner" aria-hidden />}
              {/* A check and a spinner need no words beside them, except for a screen reader. */}
              <span data-slot={Icon && Icon !== Check ? undefined : "oc-tool-quiet"}>{status}</span>
            </>}
          </span>
        </span>
      </span>
    </button>
  );
  const argsText = !showRawArguments ? "" : call.status === "input-streaming" ? call.argsText : JSON.stringify(call.args);
  const input = <Arguments role={sectionRole} args={call.args} text={argsText} limit={maxPreviewBytes} />;
  const output = call.status === "output-available" && <ToolOutput value={call.output} {...options} />;
  return (
    <div data-slot="oc-tool" data-state={call.status}>
      {Header ? <Header {...props} expanded={open} toggle={toggle} panelId={id}>{header}</Header> : header}
      {/* A chat announces "Failed" politely, and must not read out old errors when it reopens. */}
      {call.status === "output-error" &&
        <div data-slot="oc-tool-section" data-error role={grouped ? undefined : "alert"}>{call.error.message}</div>}
      <div id={id} hidden={!open} data-slot="oc-tool-details" role={grouped ? "group" : undefined} aria-label={grouped ? title : undefined}>
        {title !== call.toolName && <code data-slot="oc-tool-name">{breakable(call.toolName)}</code>}
        {showRawArguments && (ArgumentViewer
          ? <ArgumentViewer {...props} argsText={argsText} maxPreviewBytes={maxPreviewBytes}>{input}</ArgumentViewer>
          : input)}
        {call.status === "awaiting-approval" && ApprovalBar && <ApprovalBar {...props} />}
        {call.status === "output-available" && <div role={sectionRole} data-slot="oc-tool-section" aria-label="Result">
          <div data-slot="oc-tool-label">Result</div>
          {OutputViewer ? <OutputViewer {...props} output={call.output}>{output}</OutputViewer> : output}
        </div>}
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
  const { slots, tools } = config;
  const Renderer = resolveRenderer(call.toolName, config);
  const view = { defaultExpanded: !grouped, ...config.defaults, ...props, grouped: grouped ?? false };
  const fallback = <ToolCallPanel key={call.id} {...view} />;
  if (!Renderer && !slots && !tools) return fallback;
  return (
    <ToolCallErrorBoundary key={call.id} fallback={fallback}>
      {Renderer ? <Custom Renderer={Renderer} call={call} title={title} tools={tools} />
        : <ToolCallPanel {...view} slots={slots} tools={tools} />}
    </ToolCallErrorBoundary>
  );
}

/** Reads the app's title inside the boundary, because a title function can fail too. */
function Custom({ Renderer, call, title, tools }: {
  Renderer: NonNullable<ReturnType<typeof resolveRenderer>>; call: ToolCallRecord; title: string | undefined;
  tools: ToolCallCustomizationConfig["tools"];
}) {
  return <Renderer {...rendererProps(call, title || customDisplay(call, tools).title || undefined)} />;
}
