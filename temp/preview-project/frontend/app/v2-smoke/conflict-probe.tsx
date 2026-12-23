"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { GitFork } from "lucide-react";
import { createApiSessionAdapter, createSessionController } from "omnichatkit/core";
import styles from "./smoke.module.css";

const localTitle = "Kyoto by night";

export function ConflictProbe() {
  const [controller] = useState(() => createSessionController({
    adapter: createApiSessionAdapter({ baseUrl: "/v2-smoke/sessions" }),
  }));
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const { status, session, messages } = useSyncExternalStore(
    controller.subscribe, controller.getState, controller.getInitialState,
  );
  const busy = status === "SWITCHING" || status === "OPTIMISTIC_DIRTY";

  async function run(choice?: "reload" | "fork") {
    try {
      if (choice) {
        await controller.resolveConflict(choice);
      } else {
        await controller.createSession();
        await controller.submitPrompt("Kyoto");
        await controller.updateSession({ title: localTitle });
      }
    } catch (error) {
      const state = controller.getState().status;
      if (state !== "CONFLICT_PAUSED" && state !== "SYNC_ERROR") throw error;
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="conflict-title">
      <h2 id="conflict-title"><GitFork size={21} /> Session conflict</h2>
      <p>A local test API simulates two people renaming the same trip. No data is stored.</p>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{session?.title ?? "No session"}</strong>
          <code>{status}</code>
        </div>
        {session && <p>Session · {session.id} &nbsp; Messages · {messages.length}</p>}
        {status === "CONFLICT_PAUSED" && (
          <p role="alert">
            Another editor renamed this trip. Reload their version or fork a copy titled “{localTitle}”.
          </p>
        )}
        {status === "SYNC_ERROR" && <p role="alert">The local API request failed. Run the sample again.</p>}
      </div>
      <div className={styles.action}>
        {status === "CONFLICT_PAUSED" ? (
          <>
            <button type="button" onClick={() => run("reload")}>Reload</button>
            <button type="button" onClick={() => run("fork")}><GitFork size={16} /> Fork</button>
          </>
        ) : (
          <button type="button" disabled={!ready || busy} onClick={() => run()}>Simulate conflict</button>
        )}
      </div>
    </section>
  );
}
