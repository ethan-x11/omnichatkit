import { useEffect, useState } from "react";
import type { ModelDefinition } from "../../core/state/types";

function parseModels(body: unknown) {
  if (!body || typeof body !== "object" || !("data" in body) || !Array.isArray(body.data)) {
    throw new Error("Expected a models list");
  }
  const result = new Map<string, ModelDefinition>();
  for (const entry of body.data as unknown[]) {
    if (!entry || typeof entry !== "object" || !("id" in entry) || typeof entry.id !== "string") continue;
    const id = entry.id.trim();
    if (!id || result.has(id) || /embed|rerank/i.test(id) ||
      ("type" in entry && entry.type !== "llm" && entry.type !== "chat")) continue;
    // A model ID alone does not promise tool, attachment or reasoning support.
    result.set(id, {
      id, displayName: id, provider: "owned_by" in entry && typeof entry.owned_by === "string" ? entry.owned_by : "",
      contextWindowTokens: 0, modalities: ["text"],
      capabilities: { reasoning: false, toolCalling: false, a2uiCatalogIds: [], structuredOutputs: false },
    });
  }
  return {
    models: [...result.values()],
    defaultModel: "defaultModel" in body ? body.defaultModel : undefined,
    warning: "warning" in body && typeof body.warning === "string" ? body.warning : "",
  };
}

export function useDiscovery(endpoint: string | undefined) {
  const [result, setResult] = useState<ReturnType<typeof parseModels> | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => { controller.abort(); setResult(null); }, 10000);
    async function load(url: string) {
      try {
        const response = await fetch(url, { signal, cache: "no-store" });
        if (!response.ok) throw new Error("Models unavailable");
        const models = parseModels(await response.json());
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
  return { result, retry: () => { setResult(undefined); setAttempt(value => value + 1); }, clear: () => { setResult(undefined); } };
}
