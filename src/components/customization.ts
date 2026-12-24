import type { ComponentPropsWithRef, ComponentType, ReactNode } from "react";
import type { ModelControllerOptions } from "../core/models/controller";
import type { CanonicalMessage, MessagePart, ModelDefinition, ModelParameters, SessionRecord } from "../core/state/types";
import type { InputProps, TextareaProps } from "../ui/forms";
import type { VoiceInputProps } from "../ui/voice-input";
import type { ToolCallCustomizationConfig, ToolGroupSlotProps } from "./tools/customization";

export interface ManagerCustomization {
  /** Components are mounted as React elements and can use hooks. Forward className and control props. */
  components?: Partial<OmniChatSlotComponents>;
  classNames?: Partial<OmniChatClassNames>;
}

export interface ComposerProps extends ManagerCustomization {
  /** Show the file picker. Defaults to enabled only when acceptedFileTypes is supplied. */
  attachments?: boolean;
  /** Pass VoiceInput from omnichatkit/ui or enable a custom components.VoiceInput slot with true. */
  voiceInput?: boolean | ComponentType<VoiceInputProps>;
  /** Include “Listening” beside the animated bars inside the active microphone button. */
  showVoiceLabel?: boolean;
  /** Narrow model support with MIME types, wildcards or extensions, e.g. ["image/*", ".pdf"]. An empty list disables uploads. */
  acceptedFileTypes?: readonly string[] | string;
  /** Show a picker beside Send. True loads an OpenAI-compatible GET /api/models on open. */
  modelSelector?: boolean | ModelSelectorProps;
}

export interface MessageListProps extends ManagerCustomization {
  /** Show the jump button's text beside the down arrow. */
  showJumpLabel?: boolean | undefined;
  /** Keep the Thought disclosure after generation. Defaults to true. Does not change storage or inference. */
  showReasoningAfterGeneration?: boolean | undefined;
  /** Display tool activity by default. Hiding it does not affect execution, approvals or reasoning. */
  showToolCalls?: boolean;
  /** Configure individual calls. Explicit renderers take precedence over OmniChat.toolRenderers. */
  toolCallConfig?: ToolCallCustomizationConfig | undefined;
  /** Show “Edit” beside the pencil on user messages. Defaults to icon only. */
  showEditLabel?: boolean;
}

export interface MessageItemProps extends MessageListProps {
  messageId: string;
}

export interface ModelControls {
  model: ModelDefinition;
  parameters: ModelParameters;
  setParameters: (parameters: ModelParameters) => void;
  disabled: boolean;
}

export interface ModelProperty {
  /** A session parameter forwarded under this key on the next turn. */
  key: string;
  label: string;
  options: readonly { label: string; value: string | number | boolean }[];
  /** Append the selected label to the default trigger. */
  showInTrigger?: boolean;
}

export interface ModelSelectorProps extends ManagerCustomization, Pick<ModelControllerOptions, "switchPolicy"> {
  /** Selectable parameters. Use a function to offer different choices per model. */
  extraProperties?: readonly ModelProperty[] | ((model: ModelDefinition) => readonly ModelProperty[]);
  /** OpenAI-compatible list with optional reasoning.allowed_options and reasoning.default on each entry.
   * Registered definitions retain their capabilities. */
  modelsEndpoint?: string;
  /** Content callbacks take precedence over the corresponding component slots. */
  renderTrigger?: (model: ModelDefinition | null, open: boolean) => ReactNode;
  renderModelItem?: (model: ModelDefinition, selected: boolean) => ReactNode;
  renderParameterControls?: (controls: ModelControls) => ReactNode;
}

type Styled = { className?: string | undefined };
type Container = ComponentPropsWithRef<"div">;
type Action = ComponentType<ComponentPropsWithRef<"button">>;
type MessageSlot = Styled & { message: CanonicalMessage };
/** Wrap one consecutive group of tool calls. Intervening text or reasoning starts a new group. */
export interface ToolActivityProps extends MessageSlot, ToolGroupSlotProps {
  streaming: boolean;
}
type SessionSlot = { session: SessionRecord; active: boolean };
type SessionState = { archived: boolean; query: string };

/** Content slots retain their surrounding keyboard, selection and error handling. */
export interface OmniChatSlotComponents {
  ChatHeader: ComponentType<Styled>;
  EmptyState: ComponentType<Styled>;
  MessageList: ComponentType<MessageListProps>;
  MessageItem: ComponentType<MessageItemProps>;
  ToolActivity: ComponentType<ToolActivityProps>;
  MessageAvatar: ComponentType<MessageSlot>;
  MessageHeader: ComponentType<{ message: CanonicalMessage; children: ReactNode }>;
  MessageText: ComponentType<MessageSlot & { part: Extract<MessagePart, { type: "text" }> }>;
  ReasoningBlock: ComponentType<Styled & { part: Extract<MessagePart, { type: "reasoning" }> }>;
  MessageActions: ComponentType<Container>;
  EditButton: Action;
  CopyButton: Action;
  Attachment: ComponentType<Styled & { file: Extract<MessagePart, { type: "attachment" }>; remove?: () => void }>;
  Composer: ComponentType<ComposerProps>;
  ComposerInput: ComponentType<TextareaProps>;
  ComposerToolbar: ComponentType<Container>;
  AttachButton: Action;
  VoiceInput: ComponentType<VoiceInputProps>;
  SendButton: Action;
  StopButton: Action;
  SessionToolbar: ComponentType<Container>;
  SessionSearch: ComponentType<InputProps>;
  SessionItem: ComponentType<SessionSlot>;
  SessionActions: ComponentType<SessionSlot & { children: ReactNode }>;
  SessionLoading: ComponentType<SessionState>;
  SessionEmpty: ComponentType<SessionState>;
  SessionSearchEmpty: ComponentType<SessionState>;
  SessionError: ComponentType<SessionState>;
  ModelSelector: ComponentType<ModelSelectorProps>;
  ModelTrigger: ComponentType<{ model: ModelDefinition | null; open: boolean }>;
  ModelItem: ComponentType<{ model: ModelDefinition; selected: boolean }>;
  ParameterControls: ComponentType<ModelControls & Styled>;
}

/** Keys mirror the component slots in lower camel case, plus the outer containers. */
export type OmniChatClassNames = Record<Uncapitalize<keyof OmniChatSlotComponents> |
  "chatManager" | "sessionManager" | "sessionPanel" | "sessionList" | "sessionRow" |
  "modelPanel" | "modelSearch" | "modelSwitch" | "attachments", string>;
