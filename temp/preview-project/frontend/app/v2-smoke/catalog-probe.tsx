"use client";

import { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import {
  A2UIMessageProcessor, CatalogRegistry, defineCatalog, type ActionMetadata, type A2UIRendererToAgentMessage,
} from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const surfaceId = "trip";
const flights = defineCatalog({
  catalogId: "urn:demo:flights",
  schema: { components: { FlightBadge: {
    type: "object", properties: { component: { const: "FlightBadge" }, flight: { type: "string" } },
    required: ["component", "flight"],
  } } },
  components: { FlightBadge: item => item.flight },
});

type Receipt = { message: A2UIRendererToAgentMessage; metadata: ActionMetadata };

export function CatalogProbe() {
  const [inline, setInline] = useState(false);
  const [share, setShare] = useState(false);
  const [receipt, setReceipt] = useState<Receipt>();
  const [error, setError] = useState("");
  const [processor, setProcessor] = useState<A2UIMessageProcessor>();

  useEffect(() => {
    const client = new A2UIMessageProcessor({
      registry: new CatalogRegistry([flights]),
      agentCapabilities: { "1.0": { acceptsInlineCatalogs: inline } },
      onMessage(message, metadata) {
        if (metadata) setReceipt({ message, metadata });
      },
    });
    const ready = client.process({ version: "1.0", createSurface: {
      surfaceId, sendDataModel: share, dataModel: { seat: "12A" }, components: [
        { id: "root", component: "Row", children: ["route", "badge"] },
        { id: "route", component: "Text", text: "Vienna to New York" },
        { id: "badge", component: "FlightBadge", "@catalogId": flights.catalogId, flight: "OS 87" },
      ],
    } });
    if (ready) setProcessor(client);
    else setError("Could not create the trip surface.");
    return () => client.dispose();
  }, [inline, share]);

  const surface = processor?.getSurface(surfaceId);
  const badge = surface?.getComponent("badge");
  const flight = badge && processor?.resolveComponent(surfaceId, "badge")?.(badge);
  const caps = receipt?.metadata.a2uiRendererCapabilities["1.0"];
  const status = caps
    ? [caps.supportedCatalogIds.length + " catalogs", caps.inlineCatalogs ? "Schema included" : "IDs only",
      receipt.metadata.a2uiRendererDataModel ? "Data shared" : "Data private"].join(" · ")
    : "Ready to test";

  async function send() {
    try {
      await processor?.dispatchAction(surfaceId, "badge", { event: { name: "viewFlight" } });
      setError("");
    } catch {
      setError("Could not send the test action.");
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="catalog-title">
      <h2 id="catalog-title"><Layers size={21} /> Catalog sharing</h2>
      <p>The route uses Basic Text and the flight number comes from a custom catalog. Test what the agent receives locally.</p>
      <div className={styles.sample}>
        <div className={styles.toolHeader}>
          <strong>{String(surface?.getComponent("route")?.text ?? "")}</strong>
          <code>{String(flight ?? "")}</code>
        </div>
        <div className={styles.action}>
          <label className={styles.svgConsent}>
            <input type="checkbox" checked={inline} onChange={e => { setInline(e.target.checked); setReceipt(undefined); }} />
            Accept inline catalogs
          </label>
          <label className={styles.svgConsent}>
            <input type="checkbox" checked={share} onChange={e => { setShare(e.target.checked); setReceipt(undefined); }} />
            Share trip data
          </label>
        </div>
      </div>
      <div className={styles.action}>
        <button disabled={!processor} onClick={send}>Send test action</button>
        <output>{error || status}</output>
      </div>
      {receipt && <details className={styles.sample}>
        <summary>Action and transport metadata</summary>
        <pre className={styles.message}>{JSON.stringify(receipt, null, 2)}</pre>
      </details>}
    </section>
  );
}
