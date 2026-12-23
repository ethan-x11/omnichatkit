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

export interface ToolCallCustomizationConfig {
  defaults?: ToolCallDefaults;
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

export function resolveRenderer(name: string, config: ToolCallCustomizationConfig) {
  if (config.renderToolCall) return config.renderToolCall;
  const registry = config.renderers;
  if (!registry) return;
  if (Object.hasOwn(registry, name)) return registry[name];
  // Walk namespace boundaries from right to left, independent of registration order.
  for (let i = name.lastIndexOf(":"); i > 0; i = name.lastIndexOf(":", i - 1)) {
    const key = name.slice(0, i + 1) + "*";
    if (Object.hasOwn(registry, key)) return registry[key];
  }
  return Object.hasOwn(registry, "*") ? registry["*"] : undefined;
}
