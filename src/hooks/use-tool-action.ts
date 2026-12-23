import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { createToolRuntime, ToolActionDefinition } from "./tool-runtime";
import type { ToolArgs } from "./tool-schema";

export const ToolContext = createContext<ReturnType<typeof createToolRuntime> | null>(null);

export function useToolRuntime() {
  const value = useContext(ToolContext);
  if (!value) throw new Error("Tool hooks require OmniChatProvider");
  return value;
}

/** Register an exact tool name for the lifetime of this component. */
export function useToolAction<Args extends ToolArgs>(definition: ToolActionDefinition<Args> & {
  parameters: StandardSchemaV1<unknown, Args>;
}): void;
export function useToolAction(definition: ToolActionDefinition): void;
export function useToolAction(definition: ToolActionDefinition) {
  const runtime = useToolRuntime();
  const latest = useRef(definition);
  useLayoutEffect(() => { latest.current = definition; });
  // Cancel in-flight calls when the approval policy changes, even during validation.
  const requiresApproval = definition.requiresApproval ?? false;
  useLayoutEffect(() => runtime.register(definition.name, latest), [runtime, definition.name, requiresApproval]);
}

/** @deprecated Use useToolAction. */
export const useAGUIAction = useToolAction;
