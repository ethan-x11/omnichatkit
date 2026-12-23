import { useCallback, useMemo } from "react";
import { createModelController, type ModelControllerOptions } from "../core/models/controller";
import type { ModelParameters } from "../core/state/types";
import { useChatStore } from "./use-chat-store";
import { useOmniChat } from "./use-omni-chat";

/** Switch through the core controller so confirmation, negotiation and session history stay in sync. */
export function useModelSelection({ switchPolicy = "immediate" }: Pick<ModelControllerOptions, "switchPolicy"> = {}) {
  const { store, processor, transport } = useOmniChat();
  const selection = useChatStore(state => state.models);
  const models = useMemo(() => Object.values(selection.registry), [selection.registry]);
  const switchModel = useCallback<ReturnType<typeof createModelController>["switchModel"]>((modelId, options) => {
    // Include catalogs registered since the last render.
    return createModelController({
      store, transport, switchPolicy, rendererCapabilities: processor.getRendererCapabilities(),
    }).switchModel(modelId, options);
  }, [processor, store, switchPolicy, transport]);
  const setParameters = useCallback((parameters: ModelParameters) => {
    store.dispatch({ type: "model/parameters", parameters });
  }, [store]);
  return useMemo(() => ({
    ...selection, models, switchModel, setParameters,
    activeModel: selection.activeModelId === null ? null : selection.registry[selection.activeModelId] ?? null,
  }), [selection, models, switchModel, setParameters]);
}
