import { lookup } from "../state/guards";
import type { OmniChatStore } from "../store/create-store";
import type { A2UIOutboundMetadata, TransportAdapter } from "../transport";

export interface ModelControllerOptions {
  store: OmniChatStore;
  transport: TransportAdapter;
  /** Catalogs in renderer preference order. Inline definitions stay out of initial discovery. */
  rendererCapabilities: { "1.0": { supportedCatalogIds: readonly string[] } };
  /** Whether the host can run tools. Defaults to true. */
  toolCalling?: boolean;
  switchPolicy?: "immediate" | "next-turn";
  now?: () => number;
}

export type ModelSwitchResult = "applied" | "unchanged" | "confirmation-required" | "superseded";

function intersect(offered: string[], reply: A2UIOutboundMetadata | null | undefined) {
  if (reply == null) return offered;
  const version = reply["1.0"];
  if (!version || typeof version !== "object" || Array.isArray(version)) throw new Error("Invalid agent capabilities");
  const ids = version.supportedCatalogIds;
  if (ids === undefined) return offered;
  if (!Array.isArray(ids) || ids.some(id => typeof id !== "string")) throw new Error("Invalid agent catalogs");
  return offered.filter(id => ids.includes(id));
}

/** Await switchModel before sending the next turn. A session change supersedes pending work. */
export function createModelController(options: ModelControllerOptions) {
  const { store, transport, switchPolicy = "immediate", now = Date.now } = options;
  const catalogs = [...new Set(options.rendererCapabilities["1.0"].supportedCatalogIds)];

  async function switchModel(modelId: string, { confirmAbort = false } = {}): Promise<ModelSwitchResult> {
    const { models, activeSessionId, stream } = store.getState();
    if (activeSessionId === null) throw new Error("Model changes require an active session");
    if (models.negotiating) throw new Error("Model switch pending");
    const model = lookup(models.registry, modelId, "model");
    if (models.activeModelId === modelId) return "unchanged";
    if (stream.activeMessageId !== null && switchPolicy === "immediate" && !confirmAbort) return "confirmation-required";

    store.dispatch({ type: "model/negotiating", negotiating: true });
    // Navigation replaces this snapshot even if the user immediately returns to the same session.
    const pending = store.getState().models;
    if (!pending.negotiating || store.getState().activeSessionId !== activeSessionId) return "superseded";
    const current = () => store.getState().models === pending;
    try {
      if (stream.activeMessageId !== null) {
        if (switchPolicy === "immediate") store.stopStream();
        else if (store.getState().stream.activeMessageId !== null) {
          await new Promise<void>(resolve => {
            const unsubscribe = store.subscribe(state => {
              if (state.stream.activeMessageId === null || !current()) {
                unsubscribe();
                resolve();
              }
            });
          });
        }
      }
      if (!current()) return "superseded";
      const offered = catalogs.filter(id => model.capabilities.a2uiCatalogIds.includes(id));
      const reply = await transport.negotiateCapabilities?.({ "1.0": { supportedCatalogIds: [...offered] } }, modelId);
      if (!current()) return "superseded";
      const effective = {
        a2uiCatalogIds: intersect(offered, reply),
        toolCalling: options.toolCalling !== false && model.capabilities.toolCalling && reply?.toolCalling !== false,
      };
      store.dispatch({ type: "model/switch", modelId, effective, timestamp: now() });
      return "applied";
    } finally {
      if (current()) store.dispatch({ type: "model/negotiating", negotiating: false });
    }
  }
  return { switchModel };
}
