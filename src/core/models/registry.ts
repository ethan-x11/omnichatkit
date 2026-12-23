import type { ModelDefinition } from "../state/types";

export function createModelRegistry(models: readonly ModelDefinition[]): Record<string, ModelDefinition> {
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
  return Object.fromEntries(registry);
}
