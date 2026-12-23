import { createStore } from "zustand/vanilla";
import type { ModelDefinition, OmniChatState } from "../state/types";
import { lookup, requireInactiveStream } from "../state/guards";
import { recordToolOutcome } from "../tools/store";
import { createStreamRun, type StreamHandle, type StreamOptions } from "../stream/lifecycle";
import { createTelemetry, type TelemetrySink } from "../telemetry/sink";
import { activateHydrated, reduceOmniChatState, type OmniChatAction } from "./reducer";
import { isEvicted, restoreBodies, type SessionHydrationPayload } from "./session-cache";

export interface OmniChatStoreConfig {
  instanceId: string;
  models?: readonly ModelDefinition[];
  /** Supply a storage adapter's get hook before exceeding five populated sessions. */
  rehydrate?: (sessionId: string) => Promise<SessionHydrationPayload | null>;
  telemetry?: TelemetrySink;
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
    hydratedSessionIds: [],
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

/** Each call owns its snapshots, subscriptions and pending session selection. */
export function createOmniChatStore(config: OmniChatStoreConfig) {
  const store = createStore<OmniChatState>(() => initialState(config));
  const { rehydrate } = config;
  const telemetry = createTelemetry(config.telemetry);
  let selection = 0;
  let sequence = 0;
  let active: ReturnType<typeof createStreamRun> | undefined;

  function startStream(options: StreamOptions): StreamHandle {
    const abortControllerId = `stream-${String(++sequence)}`;
    const next = reduceOmniChatState(store.getState(), {
      type: "stream/start", messageId: options.messageId, abortControllerId,
    });
    const run = createStreamRun({ getState: store.getState, dispatch: commit, telemetry }, options, abortControllerId);
    active = run;
    store.setState(next, true);
    run.start();
    return run.handle;
  }

  function stopStream() {
    active?.handle.stop();
  }

  function dispatch(action: OmniChatAction) {
    if (active && action.type === "stream/finish" && store.getState().stream.abortControllerId === action.abortControllerId) {
      active.finish(action.error);
      return;
    }
    if (active && action.type === "session/select" && action.sessionId !== store.getState().activeSessionId) {
      if (action.sessionId !== null && isEvicted(store.getState(), action.sessionId)) {
        throw new Error("Use selectSession to reload evicted messages first");
      }
      stopStream();
    }
    commit(action);
  }

  function commit(action: OmniChatAction) {
    const state = store.getState();
    const next = reduceOmniChatState(state, action);
    if (action.type === "message/append" && !rehydrate &&
        state.hydratedSessionIds.some(id => !next.hydratedSessionIds.includes(id))) {
      throw new Error("Configure rehydrate before evicting session history");
    }
    if (action.type === "session/select") selection++;
    if (action.type === "stream/finish" && state !== next) active = undefined;
    store.setState(next, true);
    if (action.type === "tool/transition") {
      recordToolOutcome(telemetry, lookup(next.toolCallsById, action.toolCallId, "tool call"));
    }
  }

  /** Use for navigation. A cold selection loads and activates atomically, unless superseded. */
  async function selectSession(sessionId: string | null) {
    const state = store.getState();
    if (sessionId === null || !isEvicted(state, sessionId)) {
      dispatch({ type: "session/select", sessionId });
      if (sessionId !== null && state.hydratedSessionIds.includes(sessionId)) {
        telemetry.recordMetric("chat.session.cache_hit", 1);
      }
      return;
    }
    stopStream();
    requireInactiveStream(store.getState());
    const request = ++selection;
    telemetry.recordMetric("chat.session.cache_hit", 0);
    const span = telemetry.startSpan("chat.session.rehydrate");
    try {
      const payload = await rehydrate?.(sessionId);
      if (request !== selection) return;
      const restored = restoreBodies(store.getState(), sessionId, payload ?? null);
      store.setState(activateHydrated(restored, sessionId), true);
    } finally {
      span.end();
    }
  }

  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    subscribe: store.subscribe,
    dispatch,
    selectSession,
    startStream,
    stopStream,
  };
}

export type OmniChatStore = ReturnType<typeof createOmniChatStore>;
