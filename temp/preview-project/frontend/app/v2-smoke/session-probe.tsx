"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MessagesSquare } from "lucide-react";
import { createSessionController, exportSession, type SessionRecord, type SessionStorageAdapter } from "omnichatkit/core";
import styles from "./smoke.module.css";

function demoSession() {
  let saved: SessionRecord | undefined;
  let creates = 0;
  const adapter: SessionStorageAdapter = {
    mode: "custom",
    async create(input) {
      saved = { ...input, id: `sample_${++creates}` };
      return saved;
    },
    async update(id, patch) {
      if (saved?.id !== id) throw new Error("Unknown sample");
      saved = { ...saved, ...patch };
      return saved;
    },
    async appendMessages() { return {}; },
    async get() { return null; },
    async list() { return { sessions: [], nextCursor: null }; },
    async delete() { saved = undefined; },
  };
  return { controller: createSessionController({ adapter }), count: () => creates };
}

export function SessionProbe() {
  const [{ controller, count }] = useState(demoSession);
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [format, setFormat] = useState<"markdown" | "json">("markdown");
  const { session, messages, status } = useSyncExternalStore(
    controller.subscribe, controller.getState, controller.getInitialState,
  );
  useEffect(() => { setReady(true); }, []);
  const archived = status === "ARCHIVED";
  const busy = status === "OPTIMISTIC_DIRTY";
  const saved = status === "ACTIVE_SYNCED" || archived;

  return (
    <section className={styles.stores} aria-labelledby="session-title">
      <h2 id="session-title"><MessagesSquare size={21} /> Session lifecycle</h2>
      <p>Start a draft and send a prompt to create a session. This local simulation resets on refresh.</p>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{session?.title ?? "No session"}</strong>
          <code>{status}</code>
        </div>
        <p>Sessions created · {count()} &nbsp; Messages · {messages.length}</p>
        {saved && session && (
          <pre className={styles.transcript} aria-label="Export preview">{exportSession({ session, messages }, format)}</pre>
        )}
        {status === "SYNC_ERROR" && <p>Could not save this sample. Start a new draft to try again.</p>}
      </div>
      <form className={styles.action} onSubmit={async event => {
        event.preventDefault();
        if (!prompt.trim() || !(status === "DRAFT" || status === "ACTIVE_SYNCED")) return;
        await controller.submitPrompt(prompt);
        setPrompt("");
      }}>
        {(status === "DRAFT" || status === "ACTIVE_SYNCED") && (
          <>
            <label className={styles.prompt}>
              <input aria-label="Session prompt" placeholder="Plan a trip to Kyoto" value={prompt}
                onChange={event => setPrompt(event.target.value)} />
            </label>
            <button type="submit" disabled={!prompt.trim()}>Send prompt</button>
          </>
        )}
        {saved && (
          <>
            <button type="button" onClick={() => setFormat(format === "json" ? "markdown" : "json")}>
              {format === "json" ? "Show Markdown" : "Show JSON"}
            </button>
            <button type="button" onClick={() => controller.updateSession({ archived: !archived })}>
              {archived ? "Restore" : "Archive"}
            </button>
          </>
        )}
        <button type="button" disabled={!ready || busy} onClick={() => {
          setPrompt("");
          setFormat("markdown");
          void controller.createSession();
        }}>New draft</button>
      </form>
    </section>
  );
}
