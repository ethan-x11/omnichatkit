"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Layers, Monitor, MousePointerClick, Palette, Plus } from "lucide-react";
import { __entry as facade } from "omnichatkit";
import { createOmniChatStore } from "omnichatkit/core";
import { __entry as ui } from "omnichatkit/ui";
import { __entry as motion } from "omnichatkit/motion";
import "omnichatkit/styles.css";
import styles from "./smoke.module.css";

function StorePanel({ name, disabled }: { name: string; disabled: boolean }) {
  const [store] = useState(() => createOmniChatStore({ instanceId: name }));
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getInitialState);
  const count = state.sessionOrder.length;

  function addSession() {
    const now = Date.now();
    const number = store.getState().sessionOrder.length + 1;
    store.dispatch({
      type: "session/upsert",
      session: {
        id: String(number), title: `Session ${number}`, createdAtMs: now, updatedAtMs: now,
        pinned: false, archived: false, tags: [], modelId: null, modelParameters: {},
      },
    });
  }

  return (
    <div role="group" aria-label={name} className={styles.store}>
      <div>
        <strong>{state.instanceId}</strong>
        <span aria-live="polite">{count} {count === 1 ? "session" : "sessions"}</span>
      </div>
      <button type="button" disabled={disabled} onClick={addSession}><Plus size={16} />Add session</button>
    </div>
  );
}

export function StoreProbe() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <section className={styles.stores} aria-labelledby="stores-title">
      <h2 id="stores-title"><Layers size={21} /> Store isolation</h2>
      <p>Add a session to either store. Only its own count should change.</p>
      <div className={styles.columns}>
        <StorePanel name="Store A" disabled={!hydrated} />
        <StorePanel name="Store B" disabled={!hydrated} />
      </div>
    </section>
  );
}

export function ClientProbe() {
  const [hydrated, setHydrated] = useState(false);
  const [count, setCount] = useState(0);
  useEffect(() => setHydrated(true), []);
  const status = count === 0 ? "Ready to test" : `${count} interaction${count === 1 ? "" : "s"} confirmed`;
  return (
    <section aria-labelledby="client-title">
      <h2 id="client-title"><Monitor size={21} /> Client component</h2>
      <p>Use the button to confirm that React handles input in the browser.</p>
      <ul>
        {[facade, ui, motion].map(entry => (
          <li key={entry}><CheckCircle2 size={17} /><code>{entry}</code></li>
        ))}
        <li><Palette size={17} /><code>omnichatkit/styles.css</code></li>
      </ul>
      <div className={styles.action}>
        <button type="button" disabled={!hydrated} onClick={() => setCount(value => value + 1)}>
          <MousePointerClick size={18} /> Test interaction
        </button>
        <output>{hydrated ? status : "Waiting for JavaScript"}</output>
      </div>
    </section>
  );
}
