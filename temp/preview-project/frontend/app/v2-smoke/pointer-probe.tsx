"use client";

import { useState } from "react";
import { Braces } from "lucide-react";
import { readDataModel, updateDataModel, type DataModel } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const initial: DataModel = { trip: { "city/name": "Kyoto", stops: ["Nara", "Kobe"] } };
const city = "/trip/city~1name";
const examples = [
  { label: "Write city", path: city, value: "Osaka" },
  { label: "Delete first stop", path: "/trip/stops/0", value: null },
  { label: "Unsafe path", path: "/trip/__proto__/city", value: "Tokyo" },
  { label: "Depth limit", path: "/trip/route/day", value: "Monday", maxDepth: 2 },
  { label: "Reset root", path: "/", value: null },
  { label: "Restore trip", path: "/", value: initial },
];

export function PointerProbe() {
  const [model, setModel] = useState(initial);
  const [status, setStatus] = useState("Sample loaded");
  function apply(example: typeof examples[number]) {
    const { path, value, maxDepth } = example;
    try {
      const next = updateDataModel(model, { path, value }, { maxDepth });
      setModel(next);
      setStatus(next === model ? "No change" : example.label + " applied");
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
      setStatus("Rejected · " + error.message);
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="pointer-title">
      <h2 id="pointer-title"><Braces size={21} /> A2UI data model</h2>
      <p>Edit the trip with JSON Pointer. The depth example uses a two-level limit.</p>
      <div className={styles.modes}>
        {examples.map(example => (
          <button key={example.label} onClick={() => apply(example)}>{example.label}</button>
        ))}
      </div>
      <div className={styles.sample}>
        <output className={styles.toolHeader}>
          <strong>{status}</strong>
          <code>{city} → {String(readDataModel(model, city) ?? "Missing")}</code>
        </output>
        <pre className={styles.message}>{JSON.stringify(model, null, 2)}</pre>
      </div>
    </section>
  );
}
