"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MessagesSquare, Pin, Search } from "lucide-react";
import {
  createDisabledSessionAdapter, createMemorySessionAdapter, createSessionController,
  exportSession, type SessionPage,
} from "omnichatkit/core";
import styles from "./smoke.module.css";

type Mode = "memory" | "disabled";

export function SessionProbe() {
  const [mode, setMode] = useState<Mode>("memory");
  return (
    <section className={styles.stores} aria-labelledby="session-title">
      <h2 id="session-title"><MessagesSquare size={21} /> Session lifecycle</h2>
      <p>Send a prompt to save a draft. Switching modes or refreshing clears this sample.</p>
      <div className={styles.modes} role="group" aria-label="Local storage mode">
        <button type="button" aria-pressed={mode === "memory"} onClick={() => setMode("memory")}>Memory</button>
        <button type="button" aria-pressed={mode === "disabled"} onClick={() => setMode("disabled")}>Disabled</button>
      </div>
      <SessionSample key={mode} mode={mode} />
    </section>
  );
}

function SessionSample({ mode }: { mode: Mode }) {
  const [adapter] = useState(() => mode === "memory" ? createMemorySessionAdapter() : createDisabledSessionAdapter());
  const [controller] = useState(() => createSessionController({ adapter }));
  const [created, setCreated] = useState(0);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [page, setPage] = useState<SessionPage>({ sessions: [], nextCursor: null });
  const [ready, setReady] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [format, setFormat] = useState<"markdown" | "json">("markdown");
  const { session, messages, status } = useSyncExternalStore(
    controller.subscribe, controller.getState, controller.getInitialState,
  );
  useEffect(() => {
    setReady(true);
    return adapter.clear;
  }, [adapter]);
  useEffect(() => {
    if (adapter.mode === "disabled") return;
    const timer = setTimeout(async () => {
      setPage(await adapter.list({ limit: 2, query, archived: showArchived, ...(cursor && { cursor }) }));
    }, query ? 200 : 0);
    return () => clearTimeout(timer);
  }, [adapter, query, showArchived, cursor, session]);
  const archived = status === "ARCHIVED";
  const busy = status === "OPTIMISTIC_DIRTY" || status === "SWITCHING";
  const saved = status === "ACTIVE_SYNCED" || archived;

  return (
    <>
      {mode === "memory" ? (
        <div className={styles.history} role="group" aria-label="Session history">
          <div>
            <label className={styles.prompt}>
              <Search size={17} />
              <input type="search" aria-label="Search sessions" placeholder="Search titles" value={query}
                onChange={event => { setQuery(event.target.value); setCursor(undefined); }} />
            </label>
            <button type="button" aria-pressed={showArchived}
              onClick={() => { setShowArchived(!showArchived); setCursor(undefined); }}>Archived</button>
          </div>
          <div>
            {page.sessions.map(row => (
              <button key={row.id} type="button" aria-current={row.id === session?.id} disabled={busy}
                onClick={() => { setPrompt(""); void controller.switchSession(row.id); }}>
                {row.pinned && <Pin size={15} aria-hidden="true" />}{row.title}
              </button>
            ))}
            {!page.sessions.length && <p>{query || showArchived ? "No matching sessions" : "No saved sessions yet"}</p>}
            {cursor && <button type="button" onClick={() => setCursor(undefined)}>First page</button>}
            {page.nextCursor && (
              <button type="button" onClick={() => setCursor(page.nextCursor ?? undefined)}>Next page</button>
            )}
          </div>
        </div>
      ) : <p>Only the current thread is available. Starting a new draft clears it.</p>}
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{session?.title ?? "No session"}</strong>
          <code>{status}</code>
        </div>
        <p>{mode === "memory" && <>Sessions created · {created} &nbsp; </>}Messages · {messages.length}</p>
        {saved && session && (
          <pre className={styles.transcript} aria-label="Export preview">{exportSession({ session, messages }, format)}</pre>
        )}
        {status === "SYNC_ERROR" && <p>Could not save this sample. Start a new draft to try again.</p>}
      </div>
      <form className={styles.action} onSubmit={async event => {
        event.preventDefault();
        if (!prompt.trim() || !(status === "DRAFT" || status === "ACTIVE_SYNCED")) return;
        await controller.submitPrompt(prompt);
        if (status === "DRAFT") setCreated(count => count + 1);
        setCursor(undefined);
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
            {mode === "memory" && session && (
              <>
                <button type="button" disabled={archived} onClick={() => {
                  setCursor(undefined);
                  void controller.updateSession({ pinned: !session.pinned });
                }}>{session.pinned ? "Unpin" : "Pin"}</button>
                <button type="button" onClick={() => {
                  setCursor(undefined);
                  void controller.updateSession({ archived: !archived });
                }}>{archived ? "Restore" : "Archive"}</button>
              </>
            )}
          </>
        )}
        <button type="button" disabled={!ready || busy} onClick={() => {
          if (mode === "disabled") adapter.clear();
          setPrompt("");
          setFormat("markdown");
          void controller.createSession();
        }}>New draft</button>
      </form>
    </>
  );
}
