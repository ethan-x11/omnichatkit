import { useEffect, useState } from "react";
import type { ModelDefinition, ModelParameters } from "../../core/state/types";

export const levels = ["low", "medium", "high"] as const;
const efforts: readonly NonNullable<ModelParameters["reasoningEffort"]>[] = ["off", "on", ...levels];

interface ModelEntry {
  id?: unknown;
  owned_by?: unknown;
  type?: unknown;
  reasoning?: { allowed_options?: unknown; default?: unknown };
}

function parseModels(input: unknown) {
  const body = input as { data?: unknown; defaultModel?: unknown; warning?: unknown } | null;
  if (!Array.isArray(body?.data)) return null;
  const result = new Map<string, ModelDefinition>();
  for (const entry of body.data as (ModelEntry | null)[]) {
    if (typeof entry?.id !== "string") continue;
    const id = entry.id.trim();
    const { type, owned_by, reasoning } = entry;
    if (!id || result.has(id) || /embed|rerank/i.test(id) ||
      (type !== undefined && type !== "llm" && type !== "chat")) continue;
    const allowed = reasoning?.allowed_options;
    const reasoningOptions = Array.isArray(allowed) ? efforts.filter(value => allowed.includes(value)) : [];
    const reasoningEffort = reasoningOptions.find(value => value === reasoning?.default);
    result.set(id, {
      id, displayName: id, provider: typeof owned_by === "string" ? owned_by : "",
      contextWindowTokens: 0, modalities: ["text"],
      capabilities: { reasoning: !!reasoningOptions.length, reasoningOptions, toolCalling: false, a2uiCatalogIds: [], structuredOutputs: false },
      ...(reasoningEffort && { defaultParameters: { reasoningEffort } }),
    });
  }
  return {
    models: [...result.values()],
    defaultModel: body.defaultModel,
    warning: typeof body.warning === "string" ? body.warning : "",
  };
}

export function useDiscovery(endpoint: string | undefined) {
  const [result, setResult] = useState<ReturnType<typeof parseModels>>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => { controller.abort(); setResult(null); }, 10000);
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal, cache: "no-store" });
        const models = response.ok ? parseModels(await response.json()) : null;
        if (!signal.aborted) setResult(models);
      } catch {
        if (!signal.aborted) setResult(null);
      } finally {
        clearTimeout(timer);
      }
    }
    void load(endpoint);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [endpoint, attempt]);
  const clear = () => { setResult(undefined); };
  return { result, clear, retry: () => { clear(); setAttempt(value => value + 1); } };
}
