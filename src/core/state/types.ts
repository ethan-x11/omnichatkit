/** Normalized state owned by one chat instance. */
export interface OmniChatState {
  instanceId: string;
  activeSessionId: string | null;
  sessionsById: Record<string, SessionRecord>;
  sessionOrder: string[];
  /** Populated sessions with resident message bodies, most recent first. */
  hydratedSessionIds: string[];
  messagesById: Record<string, CanonicalMessage>;
  /** Session ID to the ordered message IDs on its active branch. */
  threadIndex: Record<string, string[]>;
  /** Parent message ID to all child IDs, including inactive siblings. */
  branchGraph: Record<string, string[]>;
  /** Roots have no parent ID. Only sessions with multiple roots need an entry. */
  branchRoots?: Record<string, string[]>;
  /** Remember each fork's selection when an ancestor hides its subtree. */
  selectedChildByParent?: Record<string, string>;
  toolCallsById: Record<string, ToolCallRecord>;
  pendingInterrupts: HITLInterrupt[];
  modelSwitches: readonly ModelSwitchMarker[];
  models: {
    registry: Record<string, ModelDefinition>;
    activeModelId: string | null;
    parameters: ModelParameters;
    negotiating: boolean;
    effective?: ModelCapabilities;
  };
  stream: {
    status: "idle" | "connecting" | "streaming" | "reconnecting" | "error";
    activeMessageId: string | null;
    abortControllerId: string | null;
    lastError: OmniChatError | null;
  };
  a2ui: {
    surfacesById: Record<string, SurfaceState>;
    activeDockedSurfaceId: string | null;
    pendingAgentCalls: Record<string, PendingFunctionCall>;
  };
}

export interface OmniChatError {
  code: string;
  message: string;
  recoverable: boolean;
}

export interface CanonicalMessage {
  id: string;
  sessionId: string;
  /** Root messages have no parent. */
  parentId: string | null;
  role: "system" | "user" | "assistant" | "tool";
  parts: MessagePart[];
  createdAtMs: number;
  modelId?: string;
}

export type MessagePart =
  | { type: "text"; id: string; text: string; isStreaming: boolean }
  | {
      type: "reasoning";
      id: string;
      text: string;
      status: "thinking" | "complete";
      startedAtMs: number;
      durationMs: number | null;
    }
  | {
      type: "tool-call";
      id: string;
      toolCallId: string;
      /** Set only in saved messages. An open chat keeps its calls in toolCallsById. */
      call?: ToolCallRecord;
    }
  | { type: "a2ui-surface"; id: string; surfaceId: string; placement: "inline" | "docked" }
  | { type: "attachment"; id: string; name: string; mimeType: string; sizeBytes: number; url?: string }
  | ({ type: "error"; id: string } & OmniChatError);

/** Session metadata remains available when inactive message bodies are evicted. */
export interface SessionRecord {
  id: string;
  title: string;
  createdAtMs: number;
  updatedAtMs: number;
  pinned: boolean;
  archived: boolean;
  tags: string[];
  modelId: string | null;
  modelParameters: ModelParameters;
  etag?: string;
}

export interface ModelSwitchMarker {
  readonly type: "model-switch";
  readonly timestamp: number;
  readonly sessionId: string;
  readonly afterMessageId: string | null;
  readonly from: string | null;
  readonly to: string;
}

export interface ModelCapabilities {
  toolCalling: boolean;
  a2uiCatalogIds: string[];
}

export interface ModelParameters {
  /** Additional scalar options configured by a model provider. */
  [key: string]: string | number | boolean | undefined;
  temperature?: number;
  maxOutputTokens?: number;
  reasoningEffort?: "off" | "on" | "low" | "medium" | "high";
  topP?: number;
}

export interface ModelDefinition {
  id: string;
  provider: string;
  displayName: string;
  contextWindowTokens: number;
  modalities: Array<"text" | "image" | "audio" | "video" | "file">;
  capabilities: {
    reasoning: boolean;
    /** Advertised modes. Reasoning models without an explicit list use low, medium and high. */
    reasoningOptions?: readonly NonNullable<ModelParameters["reasoningEffort"]>[];
    toolCalling: boolean;
    a2uiCatalogIds: string[];
    structuredOutputs: boolean;
  };
  tier?: {
    latency: "fast" | "standard" | "deep";
    cost: "low" | "medium" | "high";
  };
  defaultParameters?: ModelParameters;
}

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

interface ToolCallBase {
  id: string;
  messageId: string;
  toolName: string;
  /** Set by the host's tool policy when the call starts. */
  requiresApproval?: boolean;
  startedAtMs?: number;
  durationMs?: number;
}

interface ParsedToolCall extends ToolCallBase {
  args: Record<string, JsonValue>;
}

type NoResult = { output?: never; error?: never };

/** Partial JSON stays as text until the complete argument object is available. */
export type ToolCallRecord =
  | (ToolCallBase & NoResult & {
      status: "input-streaming";
      argsText: string;
      argsBytes?: number;
      inputError?: "invalid-arguments";
      args?: never;
    })
  | (ParsedToolCall & NoResult & { status: "input-available" | "awaiting-approval" | "executing" })
  | (ParsedToolCall & NoResult & { status: "denied" | "cancelled"; reason?: string })
  | (ParsedToolCall & { status: "output-available"; output: JsonValue; error?: never })
  | (ParsedToolCall & { status: "output-error"; error: OmniChatError; output?: never });

/** The referenced tool call owns the arguments awaiting a decision. */
export interface HITLInterrupt {
  id: string;
  toolCallId: string;
  requestedAtMs: number;
}

export interface SurfaceState {
  surfaceId: string;
  catalogId: string;
  sendDataModel: boolean;
  dataModel: Record<string, JsonValue>;
  componentsById: ReadonlyMap<string, { id: string; component: string; [key: string]: JsonValue }>;
}

export interface PendingFunctionCall {
  functionCallId: string;
  surfaceId: string;
  catalogId: string;
  functionName: string;
}
