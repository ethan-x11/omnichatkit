export type A2UIValue = null | boolean | number | string | A2UIValue[] | { [key: string]: A2UIValue };
type Fields = Record<string, A2UIValue>;
type Metadata = { extensions?: Fields };

export type DataBinding = { "@path": string };
export type FunctionCommon = { "@call": string; catalogId?: string };
export type FunctionCall = FunctionCommon & { args?: Fields };
export type IndexSystemFunction = { "@call": "@index"; args?: { offset?: Dynamic<number> } };
export type Dynamic<T> = T | DataBinding | FunctionCall;
export type ChildList = string[] | { componentId: string; path: string };
export type AccessibilityAttributes = {
  label?: Dynamic<string>;
  description?: Dynamic<string>;
  hidden?: Dynamic<boolean>;
  live?: "off" | "polite" | "assertive";
};
export type CheckRule = { condition: DataBinding | FunctionCall; message?: string };
export type Checkable = { "@checks"?: CheckRule[] };
export type ComponentCommon = Fields & Checkable & {
  id: string;
  "@catalogId"?: string;
  "@accessibility"?: AccessibilityAttributes;
  "@metadata"?: Metadata;
};
export type Component = ComponentCommon & { component: string };
export type Action =
  | { event: { name: string; userMessage?: Dynamic<string>; context?: Record<string, NonNullable<A2UIValue>> } }
  | { functionCall: FunctionCall };
type Failure = { code: string; message: string };
export type FunctionResponse = { functionCallId: string } & ({ value: A2UIValue } | { error: Failure });

type Envelope<Payloads> = {
  [K in keyof Payloads]: { version: "1.0" } & Record<K, Payloads[K]>;
}[keyof Payloads];

export type A2UIAgentToRendererMessage = Envelope<{
  createSurface: {
    surfaceId: string;
    catalogId?: string;
    sendDataModel?: boolean;
    components?: Component[];
    dataModel?: Fields;
    metadata?: Metadata;
  };
  updateComponents: { surfaceId: string; components: Component[] };
  updateDataModel: { surfaceId: string; path?: string; value: A2UIValue };
  deleteSurface: { surfaceId: string };
  callRendererFunction: { surfaceId?: string; functionCallId: string; callFunction: FunctionCall & { catalogId: string } };
  agentFunctionResponse: FunctionResponse;
}>;

export type A2UIRendererToAgentMessage = Envelope<{
  action: {
    name: string;
    userMessage?: string;
    surfaceId: string;
    sourceComponentId: string;
    catalogId?: string;
    timestamp: string;
    context: Fields;
    metadata?: Metadata;
  };
  callAgentFunction: { surfaceId: string; functionCallId: string; callFunction: FunctionCall };
  rendererFunctionResponse: FunctionResponse;
  error: Failure & ({ surfaceId: string; path?: A2UIValue } | { functionCallId: string });
}>;

export type Catalog = {
  catalogId: string;
  protocolVersion?: string;
  instructions?: string;
  metadata?: Metadata;
  components?: Record<string, Fields>;
  functions?: Record<string, Fields>;
  $defs?: Fields;
};
export type BasicCatalog = Catalog & {
  protocolVersion: "1.0";
  catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
};
export type AgentCapabilities = { "1.0": { supportedCatalogIds?: string[]; acceptsInlineCatalogs?: boolean } };
export type RendererCapabilities = { "1.0": { supportedCatalogIds: string[]; inlineCatalogs?: Catalog[] } };
export type RendererDataModel = { version: "1.0"; surfaces: Record<string, Fields> };
