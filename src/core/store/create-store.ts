import { createStore } from "zustand/vanilla";
import type { ModelDefinition, OmniChatState } from "../state/types";
import { reduceOmniChatState, type OmniChatAction } from "./reducer";

export interface OmniChatStoreConfig {
  instanceId: string;
  models?: readonly ModelDefinition[];
}

function initialState({ instanceId, models = [] }: OmniChatStoreConfig): OmniChatState {
  if (!instanceId.trim()) throw new Error("Expected a non-empty chat instance ID");
  const registry = new Map<string, ModelDefinition>();
  for (const model of models) {
    if (!model.id.trim() || registry.has(model.id)) {
      throw new Error("Expected unique, non-empty model IDs");
    }
    registry.set(model.id, {
      ...model,
      modalities: [...model.modalities],
      capabilities: { ...model.capabilities, a2uiCatalogIds: [...model.capabilities.a2uiCatalogIds] },
      ...(model.tier && { tier: { ...model.tier } }),
      ...(model.defaultParameters && { defaultParameters: { ...model.defaultParameters } }),
    });
  }
  return {
    instanceId,
    activeSessionId: null,
    sessionsById: {},
    sessionOrder: [],
    messagesById: {},
    threadIndex: {},
    branchGraph: {},
    toolCallsById: {},
    pendingInterrupts: [],
    models: { registry: Object.fromEntries(registry), activeModelId: null, parameters: {}, negotiating: false },
    stream: { status: "idle", activeMessageId: null, abortControllerId: null, lastError: null },
    a2ui: { surfacesById: {}, activeDockedSurfaceId: null, pendingAgentCalls: {} },
  };
}

/** Each call owns its snapshots and subscriptions. Write through dispatch only. */
export function createOmniChatStore(config: OmniChatStoreConfig) {
  const store = createStore<OmniChatState>(() => initialState(config));
  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    dispatch: (action: OmniChatAction) => {
      store.setState(state => reduceOmniChatState(state, action), true);
    },
  };
}

export type OmniChatStore = ReturnType<typeof createOmniChatStore>;
