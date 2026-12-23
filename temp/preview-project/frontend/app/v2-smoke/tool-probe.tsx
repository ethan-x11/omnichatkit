"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Wrench } from "lucide-react";
import { createOmniChatStore, type OmniChatStore, type ToolCallEvent } from "omnichatkit/core";
import styles from "./smoke.module.css";

function send(store: OmniChatStore, event: ToolCallEvent) {
  store.dispatch({ type: "tool/transition", toolCallId: "schedule", event });
}

function createDemo() {
  const store = createOmniChatStore({ instanceId: "tools" });
  store.dispatch({ type: "session/upsert", session: {
    id: "s", title: "Train timetable", createdAtMs: 0, updatedAtMs: 0,
    pinned: false, archived: false, tags: [], modelId: null, modelParameters: {},
  } });
  store.dispatch({ type: "message/append", message: {
    id: "reply", sessionId: "s", role: "assistant", parentId: null, createdAtMs: 0, parts: [],
  } });
  store.dispatch({
    type: "tool/start", messageId: "reply", toolCallId: "schedule", toolName: "lookupSchedule", requiresApproval: true,
  });
  send(store, { type: "input-delta", delta: '{"station":"Ky' });
  return store;
}

export function ToolProbe() {
  const [store, setStore] = useState(createDemo);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const call = state.toolCallsById.schedule;
  const status = call.status;
  const waiting = status === "awaiting-approval";
  const running = status === "executing";

  function finishInput() {
    send(store, { type: "input-delta", delta: 'oto","line":"Local"}' });
    send(store, { type: "input-end" });
  }

  return (
    <section className={styles.stores} aria-labelledby="tool-title">
      <h2 id="tool-title"><Wrench size={21} /> Tool call</h2>
      <p>Step through a simulated timetable lookup. All arguments and results stay in this preview.</p>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{call.toolName}</strong>
          <code>{status}</code>
        </div>
        <p>Arguments</p>
        <code>{status === "input-streaming" ? call.argsText : JSON.stringify(call.args)}</code>
        {waiting && <p>Allow this sample lookup?</p>}
        {status === "output-available" && <><p>Result</p><code>{JSON.stringify(call.output)}</code></>}
        {status === "output-error" && <p>{call.error.message}</p>}
        {(status === "cancelled" || status === "denied") && <p>{call.reason}</p>}
      </div>
      <div className={styles.action}>
        {status === "input-streaming" && <button type="button" disabled={!ready} onClick={finishInput}>Finish input</button>}
        {status === "input-available" && (
          <button type="button" onClick={() => send(store, { type: "request-approval", atMs: Date.now() })}>Request approval</button>
        )}
        {waiting && (
          <>
            <button type="button" onClick={() => send(store, { type: "approve", atMs: Date.now() })}>Approve</button>
            <button type="button" onClick={() => send(store, { type: "deny", reason: "Permission denied." })}>Deny</button>
          </>
        )}
        {running && (
          <>
            <button type="button" onClick={() => send(store, {
              type: "success", atMs: Date.now(), output: { departure: "09:00", platform: 4 },
            })}>Return result</button>
            <button type="button" onClick={() => send(store, {
              type: "failure", atMs: Date.now(), error: { code: "OFFLINE", message: "Timetable unavailable.", recoverable: true },
            })}>Simulate error</button>
          </>
        )}
        {(waiting || running) && (
          <button type="button" onClick={() => send(store, {
            type: "cancel", atMs: Date.now(), reason: "Lookup cancelled.",
          })}>Cancel</button>
        )}
        {status !== "input-streaming" && <button type="button" onClick={() => setStore(createDemo())}>Reset sample</button>}
      </div>
    </section>
  );
}
