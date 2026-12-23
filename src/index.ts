export { ToolCallView, type ToolCallViewProps } from "./components/tools";
export { ToolCallGroup, type ToolCallGroupProps } from "./components/tools/group";
export { OmniChatProvider, type OmniChatConfig, type OmniChatProviderProps, type OmniChatMiddleware } from "./components/provider";
export { MessageErrorBoundary, ToolCallErrorBoundary,
  type MessageErrorBoundaryProps, type ToolCallErrorBoundaryProps } from "./components/provider/boundaries";
export { OmniChatContext, useOmniChat, useChatStore, useSessions, useModelSelection, type OmniChatRuntime } from "./hooks";
export { A2UICanvas, type A2UICanvasProps, type CanvasSurface } from "./components/a2ui-canvas";
export { SurfaceErrorBoundary, type SurfaceErrorBoundaryProps } from "./components/a2ui-canvas/recovery";
export { useA2UISurface } from "./hooks/use-a2ui-surface";
export { useA2UICatalog } from "./hooks/use-a2ui-catalog";

/** @internal Entry name used by the package preview. */
export const __entry = "omnichatkit";
