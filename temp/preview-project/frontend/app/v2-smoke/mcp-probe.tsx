"use client";

import { useEffect, useRef, useState } from "react";
import { Armchair } from "lucide-react";
import { createMCPAdapter } from "omnichatkit/adapters/mcp";
import styles from "./smoke.module.css";

const catalogId = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const threadId = "rail";

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function MCPProbe() {
  const [adapter] = useState(() => createMCPAdapter({ url: "/v2-smoke/mcp", toolName: "seats" }));
  const [legacy, setLegacy] = useState(false);
  const [choice, setChoice] = useState("");
  const [phase, setPhase] = useState("Ready");
  const [ready, setReady] = useState(false);
  const current = useRef<AbortController | null>(null);
  const busy = phase === "Loading" || phase === "Selecting";
  useEffect(() => {
    setReady(true);
    return () => {
      current.current?.abort();
      adapter.clearSession(threadId);
    };
  }, [adapter]);

  function reset(mode: boolean) {
    adapter.clearSession(threadId);
    setLegacy(mode);
    setChoice("");
    setPhase("Ready");
  }

  async function run() {
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setPhase(choice ? "Selecting" : "Loading");
    try {
      if (!choice) {
        const agent = await adapter.negotiateCapabilities({ "1.0": { supportedCatalogIds: [catalogId] } });
        if (signal.aborted) return;
        if (!agent) throw new Error("Missing capabilities");
        let availability = "";
        for await (const event of adapter.send({
          threadId, runId: crypto.randomUUID(), signal,
          messages: [{ id: "seat", role: "user", content: legacy ? "legacy" : "standard" }],
        })) {
          if (event.type !== "a2ui" || !object(event.payload)) continue;
          const update = event.payload.updateDataModel;
          if (object(update) && update.surfaceId === "seats" && typeof update.value === "string") {
            availability = update.value;
          }
        }
        if (!availability) throw new Error("Missing availability");
        setChoice(availability);
        setPhase("Layout loaded");
      } else {
        const [reply] = await adapter.sendProtocolEnvelope({
          version: "1.0", action: {
            name: "window", surfaceId: "seats", sourceComponentId: "root", timestamp: new Date().toISOString(), context: {},
          },
        }, { threadId, a2uiRendererDataModel: { version: "1.0", surfaces: { seats: { car: 2 } } } }, signal) ?? [];
        if (!reply || !("updateDataModel" in reply) || typeof reply.updateDataModel.value !== "string") {
          throw new Error("Missing seat");
        }
        setChoice(reply.updateDataModel.value);
        setPhase("Selected");
      }
    } catch {
      if (!signal.aborted) setPhase("Request failed");
    } finally {
      current.current = null;
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="mcp-title">
      <h2 id="mcp-title"><Armchair size={21} /> MCP transport</h2>
      <p>Load a seat layout from the local MCP server, then choose a window seat. Both links use the same sample train.</p>
      <div className={styles.modes} role="group" aria-label="Layout metadata">
        {[false, true].map(mode => (
          <button key={String(mode)} type="button" disabled={!ready || busy} aria-pressed={legacy === mode}
            onClick={() => reset(mode)}>{mode ? "Legacy link" : "Standard link"}</button>
        ))}
      </div>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}><strong>Kyoto · Car 2</strong><code>{phase}</code></div>
        <p>{choice || "Seat availability"}</p>
      </div>
      <div className={styles.action}>
        {phase === "Selected" ? <button type="button" onClick={() => reset(legacy)}>Reset seats</button> : (
          <button type="button" disabled={!ready || busy} onClick={run}>{choice ? "Choose window" : "Load layout"}</button>
        )}
      </div>
    </section>
  );
}
