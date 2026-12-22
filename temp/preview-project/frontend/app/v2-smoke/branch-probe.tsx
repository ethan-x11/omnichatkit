"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, GitBranch, RefreshCw, Save } from "lucide-react";
import { createOmniChatStore, getActiveThread, getSiblingInfo, type BranchDraft } from "omnichatkit/core";
import styles from "./smoke.module.css";

const replies = ["The Reading Room", "Chapter & Cup", "Paperbacks and Pour-Overs"];

function draft(number: number, text: string): BranchDraft {
  return { id: String(number), createdAtMs: number, parts: [{ type: "text", id: "text", text, isStreaming: false }] };
}

function createDemo() {
  const store = createOmniChatStore({ instanceId: "branches" });
  const sessionId = "cafe";
  store.dispatch({ type: "session/upsert", session: {
    id: sessionId, title: "Café", createdAtMs: 0, updatedAtMs: 0,
    pinned: false, archived: false, tags: [], modelId: null, modelParameters: {},
  } });
  store.dispatch({ type: "message/append", message: {
    ...draft(1, "Name a bookshop café."), sessionId, parentId: null, role: "user",
  } });
  store.dispatch({ type: "message/append", message: {
    ...draft(2, replies[0]), sessionId, parentId: "1", role: "assistant",
  } });
  return store;
}

export function BranchProbe() {
  const [store] = useState(createDemo);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const next = Object.keys(state.messagesById).length + 1;

  function select(messageId: string | null) {
    if (messageId !== null) store.dispatch({ type: "branch/switch", messageId });
  }

  return (
    <section className={styles.stores} aria-labelledby="branches-title">
      <h2 id="branches-title"><GitBranch size={21} /> Conversation branches</h2>
      <p>Edit the prompt or regenerate the reply, then use the arrows to revisit earlier versions. Replies use local samples.</p>
      <div className={styles.columns}>
        {getActiveThread(state).map(message => {
          const prompt = message.role === "user";
          const name = prompt ? "Prompt" : "Reply";
          const part = message.parts[0];
          const text = part?.type === "text" ? part.text : "";
          const { index, count, previousId, nextId } = getSiblingInfo(state, message.id);
          return (
            <div key={message.id} role="group" aria-label={name} className={`${styles.store} ${styles.branch}`}>
              <div className={styles.versions}>
                <strong>{name}</strong>
                <button type="button" aria-label={`Previous ${name}`} disabled={!previousId} onClick={() => select(previousId)}>
                  <ChevronLeft size={18} />
                </button>
                <span aria-live="polite">{index + 1} / {count}</span>
                <button type="button" aria-label={`Next ${name}`} disabled={!nextId} onClick={() => select(nextId)}>
                  <ChevronRight size={18} />
                </button>
              </div>
              {prompt ? (
                <form onSubmit={event => {
                  event.preventDefault();
                  const value = String(new FormData(event.currentTarget).get("prompt")).trim();
                  if (!value || value === text) return;
                  const edited = draft(next, value);
                  store.dispatch({ type: "message/edit", messageId: message.id, draft: edited });
                  store.dispatch({ type: "message/append", message: {
                    ...draft(next + 1, replies[count % replies.length]), sessionId: message.sessionId,
                    parentId: edited.id, role: "assistant",
                  } });
                }}>
                  <label><input name="prompt" aria-label="Edit prompt" required pattern=".*\S.*" defaultValue={text} /></label>
                  <button disabled={!hydrated} type="submit"><Save size={16} />Save edit</button>
                </form>
              ) : (
                <>
                  <div className={styles.reply} aria-live="polite">{text}</div>
                  <button type="button" disabled={!hydrated} onClick={() => store.dispatch({
                    type: "message/regenerate", messageId: message.id,
                    draft: draft(next, replies[(replies.indexOf(text) + 1) % replies.length]),
                  })}><RefreshCw size={16} />Regenerate</button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
