export { OmniChat, type OmniChatProps, type ThemeConfig } from "./components/omni-chat";
export type { SessionTitleGenerator, SessionTitleRequest } from "./components/provider/session-title";
export type { ModelDefinition, ModelParameters, SessionRecord } from "./core/state/types";
export type { SessionStorageAdapter } from "./core/sessions/types";
export type { TelemetrySink } from "./core/telemetry/sink";
export type { TransportAdapter } from "./core/transport";
export type { CatalogDefinition } from "./a2ui/catalog-registry";
export type { MotionPreset } from "./motion/tokens";
export { LayoutShell, type ChatDisplayMode, type DockPosition, type LayoutShellProps } from "./components/layout-shell";
export type {
  ManagerCustomization, RootStyleProps, OmniChatSlotComponents, OmniChatClassNames, ComposerProps, MessageListProps, MessageItemProps,
  ChatSuggestion, ChatWelcome,
  ToolActivityProps, ModelControls, ModelProperty,
} from "./components/customization";
export { ModelSelector, type ModelSelectorProps } from "./components/model-selector";
export { SessionManager, type SessionManagerProps } from "./components/session-manager";
export { SessionControls, type SessionControlsProps } from "./components/session-manager/controls";
export { ChatManager, MessageList, MessageItem, ReasoningBlock, Composer, type ChatManagerProps } from "./components/chat-manager";
export { useToolAction, useToolCalls, useHITL, useInterrupts, type ToolActionDefinition } from "./hooks";
// eslint-disable-next-line @typescript-eslint/no-deprecated -- Preserve the v1 hook name during migration.
export { useAGUIAction } from "./hooks/use-tool-action";
export { HITLInterruptBar, type HITLInterruptBarProps } from "./components/tools/interrupt-bar";
export { ToolCallView, ToolCallContainer, type ToolCallViewProps, type ToolCallContainerProps } from "./components/tools";
export type {
  ToolCallCustomizationConfig, ToolCallDefaults, ToolDisplay, ToolRendererComponent, ToolRendererProps, ToolRendererRegistry,
  ToolHeaderSlotProps, ToolStatusSlotProps, ToolArgsSlotProps, ToolOutputSlotProps, ToolApprovalSlotProps, ToolGroupSlotProps,
} from "./components/tools/customization";
export { ToolCallGroup, type ToolCallGroupProps } from "./components/tools/group";
export { OmniChatProvider, type OmniChatConfig, type OmniChatProviderProps, type OmniChatMiddleware, type PersistInput } from "./components/provider";
export { MessageErrorBoundary, ToolCallErrorBoundary,
  type MessageErrorBoundaryProps, type ToolCallErrorBoundaryProps } from "./components/provider/boundaries";
export { OmniChatContext, useOmniChat, useChatStore, useSessions, useModelSelection, type OmniChatRuntime } from "./hooks";
export { A2UICanvas, type A2UICanvasClassNames, type A2UICanvasProps, type CanvasSurface } from "./components/a2ui-canvas";
export { useA2UISurfaces } from "./components/a2ui-canvas/thread-surfaces";
export type { A2UIClassNames } from "./a2ui/catalog-basic/class-names";
export { SurfaceErrorBoundary, type SurfaceErrorBoundaryProps } from "./components/a2ui-canvas/recovery";
export { useA2UISurface } from "./hooks/use-a2ui-surface";
export { useA2UICatalog } from "./hooks/use-a2ui-catalog";
