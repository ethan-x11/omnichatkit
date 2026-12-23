"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Network } from "lucide-react";
import { A2UIMessageProcessor, type A2UISurface } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const surfaceId = "trip";

function Trip({ surface }: { surface: A2UISurface }) {
  const { model } = surface;
  const binding = surface.getComponent("city")?.text;
  const path = binding && typeof binding === "object" && "@path" in binding ? String(binding["@path"]) : "/city";
  const city = useSyncExternalStore(
    listener => model.subscribe(path, listener),
    () => model.read(path),
    () => model.read(path),
  );
  const children = surface.root?.children;
  return (
    <dl>
      <div><dt>Components</dt><dd>{surface.size}</dd></div>
      {Array.isArray(children) && children.map(id => {
        const node = surface.getComponent(String(id));
        const text = node?.text;
        const label = id === "city" ? "City" : "Fare";
        return <div key={String(id)}><dt>{label}</dt><dd>
          {typeof text === "string" ? text : node ? String(city) : "Pending"}
        </dd></div>;
      })}
    </dl>
  );
}

export function ProcessorProbe() {
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("No active trip");
  const [processor] = useState(() => new A2UIMessageProcessor({
    onWarning: (_, id) => setStatus("Missing child: " + id),
    onMessage: message => {
      if ("error" in message) setStatus(message.error.code === "CYCLIC_REFERENCE"
        ? "Cycle rejected. Trip unchanged." : message.error.message);
    },
  }));
  const surface = useSyncExternalStore(
    listener => processor.subscribe(surfaceId, listener),
    () => processor.getSurface(surfaceId),
    () => undefined,
  );
  useEffect(() => {
    setReady(true);
    return () => processor.dispose();
  }, [processor]);

  function send(payload: object, success: string) {
    if (processor.process({ version: "1.0", ...payload })) setStatus(success);
  }

  return (
    <section className={styles.stores} aria-labelledby="processor-title">
      <h2 id="processor-title"><Network size={21} /> Surface lifecycle</h2>
      <p>Create a trip with a city, then stream in the fare. Try a circular link to check that the last valid trip stays visible.</p>
      <div className={styles.sample}>
        <output className={styles.toolHeader}><strong>{status}</strong></output>
        {surface && <Trip surface={surface} />}
      </div>
      <div className={styles.action}>
        {!surface ? (
          <button disabled={!ready} onClick={() => send({ createSurface: {
            surfaceId, dataModel: { city: "Kyoto" }, components: [
              { id: "root", component: "Row", children: ["city", "fare"] },
              { id: "city", component: "Text", text: { "@path": "/city" } },
            ],
          } }, "Waiting for fare")}>Create trip</button>
        ) : (
          <>
            <button disabled={!!surface.getComponent("fare")} onClick={() => send({ updateComponents: {
              surfaceId, components: [{ id: "fare", component: "Text", text: "$125" }],
            } }, "Fare received")}>Send fare</button>
            <button onClick={() => send({ updateDataModel: {
              surfaceId, path: "/city", value: surface.model.read("/city") === "Kyoto" ? "Osaka" : "Kyoto",
            } }, "City updated")}>Update city</button>
            <button onClick={() => send({ updateComponents: {
              surfaceId, components: [{ id: "city", component: "Card", child: "root" }],
            } }, "Cycle accepted")}>Try cycle</button>
            <button onClick={() => { setStatus("Turn complete"); processor.finishTurn(); }}>Finish turn</button>
            <button onClick={() => send({ deleteSurface: { surfaceId } }, "Trip deleted")}>Delete trip</button>
          </>
        )}
      </div>
    </section>
  );
}
