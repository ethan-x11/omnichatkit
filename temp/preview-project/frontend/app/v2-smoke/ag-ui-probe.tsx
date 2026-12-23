"use client";

import { useEffect, useRef, useState } from "react";
import { Cable } from "lucide-react";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

import styles from "./smoke.module.css";

const adapter = createAGUIAdapter({ url: "/v2-smoke/ag-ui" });
const initial = { text: "", tool: "", args: "", updates: 0, surface: "", platform: "" };

export function AGUIProbe() {
  const current = useRef<AbortController | null>(null);
  const [sample, setSample] = useState(initial);
  const [phase, setPhase] = useState("Loading");
  useEffect(() => {
    setPhase("Ready");
    return () => { current.current?.abort(); };
  }, []);

  async function run(action: boolean) {
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    try {
      if (action) {
        setPhase("Sending");
        const [response] = await adapter.sendProtocolEnvelope({
          version: "1.0", action: {
            name: "platform", surfaceId: sample.surface, sourceComponentId: "root",
            timestamp: new Date().toISOString(), context: {},
          },
        }, { threadId: "train" }, signal) ?? [];
        if (!response || !("updateDataModel" in response) || typeof response.updateDataModel.value !== "string") {
          throw new Error("Missing platform");
        }
        const platform = response.updateDataModel.value;
        setSample(prev => ({ ...prev, platform }));
      } else {
        setSample(initial);
        setPhase("Connecting");
        for await (const event of adapter.send({
          threadId: "train", runId: crypto.randomUUID(), signal,
          messages: [{ id: "prompt", role: "user", content: "When is my train?" }],
        })) {
          if (event.type === "run-started") setPhase("Streaming");
          if (event.type === "text-delta") setSample(prev => ({ ...prev, text: prev.text + event.delta }));
          if (event.type === "state-delta") setSample(prev => ({ ...prev, updates: prev.updates + 1 }));
          if (event.type === "error") throw new Error("Sample failed");
          if (event.type === "tool-call" || event.type === "a2ui") {
            const data = event.payload;
            if (!data || typeof data !== "object" || Array.isArray(data)) continue;
            if (event.type === "tool-call") {
              if (data.type === "start") setSample(prev => ({ ...prev, tool: String(data.toolName) }));
              if (data.type === "input-delta") setSample(prev => ({ ...prev, args: prev.args + data.delta }));
            } else {
              const surface = data.createSurface;
              if (surface && typeof surface === "object" && !Array.isArray(surface)) {
                setSample(prev => ({ ...prev, surface: String(surface.surfaceId) }));
              }
            }
          }
        }
      }
      if (!signal.aborted) setPhase("Complete");
    } catch {
      if (!signal.aborted) setPhase("Request failed");
    } finally {
      if (current.current === controller) current.current = null;
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="ag-ui-title">
      <h2 id="ag-ui-title"><Cable size={21} /> AG-UI transport</h2>
      <p>Stream a timetable from the local test server, then request the platform with an A2UI action.</p>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{sample.text || "Kyoto train"}</strong>
          <code>{phase}</code>
        </div>
        {sample.tool && <p>Tool · {sample.tool} <code>{sample.args}</code></p>}
        {sample.updates > 0 && <p>{sample.updates} state update{sample.surface && ` · Surface · ${sample.surface}`}</p>}
        {sample.platform && <strong>{sample.platform}</strong>}
      </div>
      <div className={styles.action}>
        {["Streaming", "Connecting", "Sending"].includes(phase) ? (
          <button type="button" onClick={() => { current.current?.abort(); setPhase("Stopped"); }}>Stop sample</button>
        ) : (
          <>
            {phase === "Complete" && sample.surface && !sample.platform && (
              <button type="button" onClick={() => run(true)}>Show platform</button>
            )}
            <button type="button" disabled={phase === "Loading"} onClick={() => run(false)}>Start sample</button>
          </>
        )}
      </div>
    </section>
  );
}
