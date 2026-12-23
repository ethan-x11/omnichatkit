"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowRightLeft } from "lucide-react";
import { createModelController, createOmniChatStore, type ModelDefinition } from "omnichatkit/core";
import { createClassicAdapter } from "omnichatkit/adapters/classic";
import styles from "./smoke.module.css";

const url = "/v2-smoke/classic";
const catalog = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const rendererCapabilities = { "1.0": { supportedCatalogIds: [catalog] } };
const quick: ModelDefinition = {
  id: "quick", displayName: "Quick", provider: "Sample", contextWindowTokens: 4096, modalities: ["text"],
  capabilities: { toolCalling: false, reasoning: false, structuredOutputs: false, a2uiCatalogIds: [] },
};
const guide: ModelDefinition = {
  ...quick, id: "guide", displayName: "Guide",
  capabilities: { ...quick.capabilities, toolCalling: true, a2uiCatalogIds: [catalog] },
};
const transport = createClassicAdapter({ url });
const legacy = createClassicAdapter({ url, chatApiSchema: {
  apiRequestSchema: { messagesKey: "history", userMessageKey: "query" },
  apiResponseSchema: { contentPath: "$.results[0].reply" },
} });

function sampleStore() {
  const store = createOmniChatStore({ instanceId: "classic", models: [quick, guide] });
  store.dispatch({ type: "session/upsert", session: {
    id: "rail", title: "Kyoto", modelId: quick.id, modelParameters: {}, createdAtMs: 0, updatedAtMs: 0,
    tags: [], pinned: false, archived: false,
  } });
  return store;
}

export function ClassicProbe() {
  const [store, setStore] = useState(sampleStore);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setReady(true);
    return store.stopStream;
  }, [store]);

  const { models, messagesById, modelSwitches, stream } = state;
  const active = models.registry[models.activeModelId ?? ""];
  const marker = modelSwitches[0];
  const busy = stream.activeMessageId !== null;
  const answer = messagesById.answer?.parts[0];
  const platform = messagesById.platform?.parts[0];
  const status = failed ? "Request failed" : models.negotiating ? "Switch queued" : busy ? "Streaming"
    : platform ? "Complete" : stopped ? "Reply stopped" : answer ? "Reply complete" : "Ready";

  async function send() {
    if (!active) return;
    const messageId = marker ? "platform" : "answer";
    const content = marker ? "Which platform?" : "When is the train?";
    store.dispatch({ type: "message/append", message: {
      id: messageId, role: "assistant", sessionId: "rail", parentId: marker ? "answer" : null,
      parts: [], modelId: active.id, createdAtMs: Date.now(),
    } });
    const run = store.startStream({ messageId, open: ({ signal }) => (marker ? legacy : transport).send({
      runId: messageId, threadId: "rail", messages: [{ id: "prompt", role: "user", content }],
      forwardedProps: { model: active.id }, signal,
    }) });
    const outcome = await run.done;
    if (outcome === "stopped") setStopped(true);
    if (outcome === "error") setFailed(true);
    setConfirm(false);
  }

  async function change(switchPolicy: "immediate" | "next-turn", confirmAbort = false) {
    const controller = createModelController({ store, transport, switchPolicy, rendererCapabilities });
    try {
      const result = await controller.switchModel(guide.id, { confirmAbort });
      setConfirm(result === "confirmation-required");
    } catch {
      setFailed(true);
    }
  }

  function reset() {
    setConfirm(false);
    setStopped(false);
    setFailed(false);
    setStore(sampleStore());
  }

  return (
    <section className={styles.stores} aria-labelledby="classic-title">
      <h2 id="classic-title"><ArrowRightLeft size={21} /> Classic transport</h2>
      <p>Stream a train update with Quick. Switch to Guide during the reply or wait for the next turn.</p>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}><strong>{active?.displayName}</strong><code>{status}</code></div>
        <p>{answer?.type === "text" ? answer.text : "When is the train?"}</p>
        {confirm && <p>Stop this reply and switch to Guide? The text so far will stay in the chat.</p>}
        {marker && <p>{models.registry[marker.from ?? ""]?.displayName} → {models.registry[marker.to]?.displayName}
          {models.effective?.toolCalling && " · Tools enabled"} · {models.effective?.a2uiCatalogIds.length} catalog</p>}
        {platform?.type === "text" && <p>{platform.text}</p>}
      </div>
      <div className={styles.action}>
        {failed || platform ? <button type="button" disabled={busy} onClick={reset}>Reset sample</button>
          : marker ? <button type="button" disabled={busy} onClick={send}>Check platform</button>
          : !messagesById.answer ? <button type="button" disabled={!ready} onClick={send}>Stream sample</button>
          : confirm ? <>
            <button type="button" onClick={() => change("immediate", true)}>Confirm switch</button>
            <button type="button" onClick={() => setConfirm(false)}>Keep streaming</button>
          </> : <>
            <button type="button" disabled={models.negotiating} onClick={() => change("immediate")}>Switch now</button>
            {busy && <button type="button" disabled={models.negotiating} onClick={() => change("next-turn")}>Next turn</button>}
          </>}
      </div>
    </section>
  );
}
