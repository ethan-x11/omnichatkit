"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Database, RotateCcw } from "lucide-react";
import { createOmniChatStore, getActiveThread, type CanonicalMessage } from "omnichatkit/core";
import styles from "./smoke.module.css";

const samples = {
  Books: "Recommend a short mystery novel.",
  Travel: "Plan a weekend in Kyoto.",
  Music: "Make a playlist for a rainy day.",
  Garden: "Which herbs grow well indoors?",
  Cooking: "Suggest a recipe with fresh basil.",
  Design: "Choose colors for a reading nook.",
};

function sample(id: string): CanonicalMessage {
  const text = samples[id as keyof typeof samples];
  return {
    id, sessionId: id, parentId: null, role: "user", createdAtMs: 0,
    parts: [{ type: "text", id: "prompt", text, isStreaming: false }],
  };
}

function createDemo(onRead: (result: string) => void) {
  const store = createOmniChatStore({
    instanceId: "cache",
    rehydrate: id => Promise.resolve({ messages: [sample(id)] }),
    telemetry: {
      startSpan: () => ({ end: () => onRead("Reloaded from sample data") }),
      recordMetric: (name, value) => {
        if (name === "chat.session.cache_hit" && value === 1) onRead("Cache hit");
      },
    },
  });
  for (const id of Object.keys(samples)) {
    store.dispatch({ type: "session/upsert", session: {
      id, title: id, createdAtMs: 0, updatedAtMs: 0, pinned: false, archived: false,
      tags: [], modelId: null, modelParameters: {},
    } });
    store.dispatch({ type: "session/select", sessionId: id });
    store.dispatch({ type: "message/append", message: sample(id) });
  }
  return store;
}

export function CacheProbe() {
  const [result, setResult] = useState("Ready");
  const [store] = useState(() => createDemo(setResult));
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const part = getActiveThread(state)[0]?.parts[0];

  return (
    <section className={styles.stores} aria-labelledby="cache-title">
      <h2 id="cache-title"><Database size={21} /> Session cache</h2>
      <p>Open a conversation marked Reload. The least recently used conversation will leave the cache.</p>
      <div className={styles.sessions}>
        {state.sessionOrder.map(id => (
          <button key={id} type="button" aria-pressed={state.activeSessionId === id}
            disabled={!hydrated} onClick={() => store.selectSession(id).catch(() => setResult("Reload failed"))}>
            {id}
            <span>{state.hydratedSessionIds.includes(id) ? "Cached" : <><RotateCcw size={13} />Reload</>}</span>
          </button>
        ))}
      </div>
      <div className={styles.store} aria-live="polite">
        <div>
          <strong>{state.activeSessionId}</strong>
          <span>{part?.type === "text" && part.text}</span>
        </div>
        <div>
          <strong>{state.hydratedSessionIds.length} / {state.sessionOrder.length} cached</strong>
          <span>{result}</span>
        </div>
      </div>
    </section>
  );
}
