"use client";

import { useEffect, useRef, useState } from "react";
import { Tickets } from "lucide-react";
import { createA2AAdapter } from "omnichatkit/adapters/a2a";
import styles from "./smoke.module.css";

const adapter = createA2AAdapter({ url: "/v2-smoke/a2a", sendDataModel: true });

export function A2AProbe() {
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState(false);
  const [pass, setPass] = useState<{ title: string; share: boolean }>();
  const [fare, setFare] = useState("");
  const [phase, setPhase] = useState("Ready");
  const current = useRef<AbortController | null>(null);
  const busy = phase === "Loading" || phase === "Checking";
  useEffect(() => {
    setReady(true);
    return () => { current.current?.abort(); };
  }, []);

  function reset(enabled: boolean) {
    setSync(enabled);
    setPass(undefined);
    setFare("");
    setPhase("Ready");
  }

  async function run() {
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setPhase(pass ? "Checking" : "Loading");
    try {
      if (!pass) {
        let title = "";
        let share: boolean | undefined;
        for await (const event of adapter.send({
          threadId: "rail", runId: crypto.randomUUID(), signal,
          messages: [{ id: crypto.randomUUID(), role: "user", content: sync ? "Load pass with sync" : "Load pass" }],
        })) {
          if (event.type === "text-delta") title += event.delta;
          if (event.type !== "a2ui") continue;
          const item = event.payload;
          if (item && typeof item === "object" && !Array.isArray(item)) {
            const surface = item.createSurface;
            if (surface && typeof surface === "object" && !Array.isArray(surface) && surface.surfaceId === "pass") {
              share = sync && surface.sendDataModel === true;
            }
          }
        }
        if (!title || share === undefined) throw new Error("Missing pass");
        setPass({ title, share });
        setPhase("Pass loaded");
      } else {
        const [result] = await adapter.sendProtocolEnvelope({
          version: "1.0", action: {
            name: "fare", surfaceId: "pass", sourceComponentId: "root", timestamp: new Date().toISOString(), context: {},
          },
        }, {
          threadId: "rail", sendDataModel: pass.share,
          a2uiRendererDataModel: { version: "1.0", surfaces: { pass: { passengers: 2 } } },
        }, signal) ?? [];
        if (!result || !("updateDataModel" in result) || typeof result.updateDataModel.value !== "string") {
          throw new Error("Missing fare");
        }
        setFare(result.updateDataModel.value);
        setPhase("Complete");
      }
    } catch {
      if (!signal.aborted) setPhase("Request failed");
    } finally {
      current.current = null;
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="a2a-title">
      <h2 id="a2a-title"><Tickets size={21} /> A2A transport</h2>
      <p>Load a sample pass for two passengers. Turn on sync to share the passenger count with the local fare service.</p>
      <div className={styles.modes} role="group" aria-label="Passenger data sync">
        {[false, true].map(enabled => (
          <button key={String(enabled)} type="button" disabled={!ready || busy} aria-pressed={sync === enabled}
            onClick={() => reset(enabled)}>{enabled ? "Sync on" : "Sync off"}</button>
        ))}
      </div>
      <div className={styles.sample} aria-live="polite">
        <div className={styles.toolHeader}>
          <strong>{pass?.title ?? "Day pass"}</strong>
          <code>{phase}</code>
        </div>
        <p>{fare || "Sample fare · ¥1,100 per passenger"}</p>
      </div>
      <div className={styles.action}>
        {fare ? <button type="button" onClick={() => reset(sync)}>Reset pass</button> : (
          <button type="button" disabled={!ready || busy} onClick={run}>{pass ? "Check fare" : "Load pass"}</button>
        )}
      </div>
    </section>
  );
}
