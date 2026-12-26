import type { ComponentType, ReactNode } from "react";
import type { JsonValue, ToolCallRecord } from "../../core/state/types";

export interface ToolCallDefaults {
  defaultExpanded?: boolean;
  /** Hide the built-in arguments and copy control when false. */
  showRawArguments?: boolean;
  showExecutionDuration?: boolean;
  /** UTF-8 preview size, default 32 KiB. */
  maxPreviewBytes?: number;
}

export interface ToolRendererProps<Args = Record<string, JsonValue>, Output = JsonValue> {
  call: ToolCallRecord;
  title: string;
  status: ToolCallRecord["status"];
  args: Args | undefined;
  output: Output | undefined;
}

export type ToolRendererComponent<Args = Record<string, JsonValue>, Output = JsonValue> =
  ComponentType<ToolRendererProps<Args, Output>>;
export type ToolRendererRegistry = Readonly<Record<string, ToolRendererComponent>>;

export interface ToolHeaderSlotProps extends ToolRendererProps {
  expanded: boolean;
  toggle: () => void;
  panelId: string;
  /** The standard trigger, with any status override applied. */
  children: ReactNode;
}
export interface ToolStatusSlotProps extends ToolRendererProps {
  label: string;
}
export interface ToolArgsSlotProps extends ToolRendererProps {
  /** Partial text while streaming, then the serialized arguments. */
  argsText: string;
  maxPreviewBytes: number;
  children: ReactNode;
}
export interface ToolOutputSlotProps extends ToolRendererProps {
  output: JsonValue;
  children: ReactNode;
}
export type ToolApprovalSlotProps = ToolRendererProps;
export interface ToolGroupSlotProps {
  calls: readonly ToolCallRecord[];
  children: ReactNode;
}

export interface ToolDisplay {
  /** Replaces the readable name. A function runs once the arguments are complete. */
  title?: string | ((props: ToolRendererProps & { args: Record<string, JsonValue> }) => string);
  /** Decorative. Defaults to an icon that fits the tool's name. */
  icon?: ReactNode;
}

export interface ToolCallCustomizationConfig {
  defaults?: ToolCallDefaults & {
    /** "auto" shows the steps of a reply while it is written, then folds them. Failed steps and interfaces stay in view.
     * Defaults to "open" with `defaultExpanded`, which would otherwise open details that nobody sees. */
    activity?: "auto" | "open" | "closed";
  };
  /** Titles and icons in the standard view and in approvals. Takes the same keys as `renderers`. */
  tools?: Readonly<Record<string, ToolDisplay>>;
  /** Exact names, namespace prefixes ending in :*, or a global *. */
  renderers?: ToolRendererRegistry;
  slots?: {
    Header?: ComponentType<ToolHeaderSlotProps>;
    StatusBadge?: ComponentType<ToolStatusSlotProps>;
    ArgumentViewer?: ComponentType<ToolArgsSlotProps>;
    OutputViewer?: ComponentType<ToolOutputSlotProps>;
    ApprovalBar?: ComponentType<ToolApprovalSlotProps>;
    GroupContainer?: ComponentType<ToolGroupSlotProps>;
  };
  /** Takes precedence over every registered renderer, including when it returns null. */
  renderToolCall?: (props: ToolRendererProps<unknown, unknown>) => ReactNode;
}

export function rendererProps(call: ToolCallRecord, title = call.toolName): ToolRendererProps {
  return { call, title, status: call.status, args: call.args, output: call.output };
}

/** Entries for a tool: its exact name, then the longest namespace prefix, then *. */
export function configured<T>(registry: Readonly<Record<string, T>> | undefined, name: string) {
  if (!registry) return [];
  const keys = [name];
  // Walk namespace boundaries from right to left, independent of registration order.
  for (let i = name.lastIndexOf(":"); i > 0; i = name.lastIndexOf(":", i - 1)) keys.push(name.slice(0, i + 1) + "*");
  return [...keys, "*"].filter(key => Object.hasOwn(registry, key)).map(key => registry[key]);
}

export function resolveRenderer(name: string, config: ToolCallCustomizationConfig) {
  return config.renderToolCall ?? configured(config.renderers, name)[0];
}
