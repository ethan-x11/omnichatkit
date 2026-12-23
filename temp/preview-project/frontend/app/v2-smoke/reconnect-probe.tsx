"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Radio } from "lucide-react";
import { createOmniChatStore, ResumableStreamError } from "omnichatkit/core";
import styles from "./smoke.module.css";

function createDemo() {
  const store = createOmniChatStore({ instanceId: "reconnect" });
  store.dispatch({ type: "session/upsert", session: {
    id: "s", title: "Journey", createdAtMs: 0, updatedAtMs: 0,
    pinned: false, archived: false, tags: [], modelId: null, modelParameters: {},
  } });
  store.dispatch({ type: "message/append", message: {
    id: "reply", sessionId: "s", role: "assistant", parentId: null, createdAtMs: 0, parts: [],
  } });
  store.dispatch({ type: "tool/start", messageId: "reply", toolCallId: "lookup", toolName: "lookupSchedule" });
  for (const event of [
    { type: "input-delta", delta: "{}" }, { type: "input-end" }, { type: "execute", atMs: 0 },
    { type: "success", output: "Platform 4", atMs: 100 },
  ] as const) store.dispatch({ type: "tool/transition", toolCallId: "lookup", event });
  return store;
}

export function ReconnectProbe() {
  const [store, setStore] = useState(createDemo);
  const [ready, setReady] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  useEffect(() => {
    setReady(true);
    return store.stopStream;
  }, [store]);

  const part = state.messagesById.reply.parts.find(item => item.type === "text");
  const tool = state.toolCallsById.lookup;
  const active = state.stream.activeMessageId !== null;

  function run(mode: "once" | "always" | "resume") {
    if (mode !== "resume") setAttempts(0);
    store.startStream({
      messageId: "reply",
      async *open({ cursor }) {
        setAttempts(value => value + 1);
        if (mode !== "resume" && cursor === null) {
          yield { type: "text-delta", partId: "reply", delta: "Your train departs at 09:00." };
          throw new ResumableStreamError("departure");
        }
        if (mode === "always") throw new ResumableStreamError("departure");
        yield { type: "text-delta", partId: "reply", delta: " It arrives at 09:45." };
      },
    });
  }

  return (
    <section className={styles.stores} aria-labelledby="reconnect-title">
      <h2 id="reconnect-title"><Radio size={21} /> Stream recovery</h2>
      <p>Simulate a dropped connection. The sample keeps the timetable result and resumes after the last received text.</p>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>Connection attempts · {attempts}</strong>
          <code>{state.stream.status}</code>
        </div>
        <p>Timetable result · {tool.status === "output-available" && String(tool.output)}</p>
        <div>{part?.text || "Waiting for the sample."}</div>
        {state.stream.lastError && <p>{state.stream.lastError.message} Automatic retries exhausted.</p>}
      </div>
      <div className={styles.action}>
        {active ? (
          <button type="button" onClick={store.stopStream}>Stop stream</button>
        ) : attempts === 0 ? (
          <>
            <button type="button" disabled={!ready} onClick={() => run("once")}>Drop once</button>
            <button type="button" disabled={!ready} onClick={() => run("always")}>Keep dropping</button>
          </>
        ) : (
          <>
            {state.stream.lastError && <button type="button" onClick={() => run("resume")}>Retry</button>}
            <button type="button" onClick={() => { setStore(createDemo()); setAttempts(0); }}>Reset sample</button>
          </>
        )}
      </div>
    </section>
  );
}
