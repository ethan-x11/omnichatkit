import type { JsonValue } from "./state/types";
import type { NormalizedStreamEvent } from "./stream/frames";

type Fields = Record<string, JsonValue>;
type Envelope<Key extends string> = {
  [K in Key]: { version: "1.0" } & Record<K, Fields>;
}[Key];

export type A2UIAgentToRendererMessage = Envelope<
  "createSurface" | "updateComponents" | "updateDataModel" | "deleteSurface" | "callRendererFunction" | "agentFunctionResponse"
>;
export type A2UIRendererToAgentMessage = Envelope<
  "action" | "callAgentFunction" | "rendererFunctionResponse" | "error"
>;
export type A2UIOutboundMetadata = Fields;

// Preserve native AbortSignal compatibility without requiring DOM ambient declarations.
export type TransportSignal = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void): void;
  removeEventListener(type: "abort", listener: () => void): void;
};

export interface TransportSendRequest {
  threadId: string;
  runId: string;
  /** Request incremental delivery. Omit to keep the adapter's default. */
  streaming?: boolean | undefined;
  /** Local result lookup. Built-in adapters do not send these settings to the agent. */
  a2ui?: {
    /** Exact, case-sensitive tool name. Omit to disable tool-result rendering. */
    toolName?: string;
    /** Top-level field or absolute JSON Pointer. Omit to read the whole result. */
    identifier?: string;
  };
  messages: readonly (Fields & { id: string; role: string })[];
  state?: JsonValue;
  tools?: readonly Fields[];
  context?: readonly Fields[];
  forwardedProps?: Fields;
  /** Per-turn renderer metadata, including any opted-in surface data. */
  metadata?: A2UIOutboundMetadata;
  signal?: TransportSignal;
}

export interface TransportAdapter {
  readonly protocol: "ag-ui" | "a2a" | "mcp" | "classic" | "custom";
  send(request: TransportSendRequest): AsyncIterable<NormalizedStreamEvent>;
  sendProtocolEnvelope?(
    envelope: A2UIRendererToAgentMessage, metadata: A2UIOutboundMetadata, signal: TransportSignal,
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Fire-and-forget transports may return Promise<void>.
  ): Promise<A2UIAgentToRendererMessage[] | void>;
  negotiateCapabilities?(rendererCapabilities: Fields, modelId?: string): Promise<Fields | null>;
}
