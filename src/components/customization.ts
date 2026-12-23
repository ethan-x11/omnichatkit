import type { ComponentPropsWithRef, ComponentType, ReactNode } from "react";
import type { ModelControllerOptions } from "../core/models/controller";
import type { CanonicalMessage, MessagePart, ModelDefinition, ModelParameters, SessionRecord } from "../core/state/types";
import type { InputProps, TextareaProps } from "../ui/forms";

export interface ManagerCustomization {
  /** Components are mounted as React elements and can use hooks. Forward className and control props. */
  components?: Partial<OmniChatSlotComponents>;
  classNames?: Partial<OmniChatClassNames>;
}

export interface ComposerProps extends ManagerCustomization {
  /** Narrow model support with MIME types, wildcards or extensions, e.g. ["image/*", ".pdf"]. An empty list disables uploads. */
  acceptedFileTypes?: readonly string[] | string;
  /** Show a picker beside Send. True loads an OpenAI-compatible GET /api/models on open. */
  modelSelector?: boolean | { modelsEndpoint: string };
}

export interface MessageItemProps extends ManagerCustomization {
  messageId: string;
}

export interface ModelControls {
  model: ModelDefinition;
  parameters: ModelParameters;
  setParameters: (parameters: ModelParameters) => void;
  disabled: boolean;
}

export interface ModelSelectorProps extends ManagerCustomization, Pick<ModelControllerOptions, "switchPolicy"> {
  /** OpenAI-compatible model list. Registered definitions retain their capabilities. */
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
type SessionSlot = { session: SessionRecord; active: boolean };
type SessionState = { archived: boolean; query: string };

/** Content slots retain their surrounding keyboard, selection and error handling. */
export interface OmniChatSlotComponents {
  ChatHeader: ComponentType<Styled>;
  EmptyState: ComponentType<Styled>;
  MessageList: ComponentType<ManagerCustomization>;
  MessageItem: ComponentType<MessageItemProps>;
  MessageAvatar: ComponentType<MessageSlot>;
  MessageHeader: ComponentType<{ message: CanonicalMessage; children: ReactNode }>;
  MessageText: ComponentType<MessageSlot & { part: Extract<MessagePart, { type: "text" }> }>;
  ReasoningBlock: ComponentType<Styled & { part: Extract<MessagePart, { type: "reasoning" }> }>;
  MessageActions: ComponentType<Container>;
  Attachment: ComponentType<Styled & { file: Extract<MessagePart, { type: "attachment" }>; remove?: () => void }>;
  Composer: ComponentType<ComposerProps>;
  ComposerInput: ComponentType<TextareaProps>;
  ComposerToolbar: ComponentType<Container>;
  AttachButton: Action;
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
