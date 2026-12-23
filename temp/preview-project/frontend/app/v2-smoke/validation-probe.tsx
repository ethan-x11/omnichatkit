"use client";

import { useState } from "react";
import { FileCheck2 } from "lucide-react";
import { validateAgentToRenderer } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const version = "1.0";
const surfaceId = "trip";
const update = { surfaceId, path: "/city" };
const title = { id: "root", component: "Text", text: "Kyoto" };
const samples = [
  { label: "Delete value", message: { version, updateDataModel: { ...update, value: null } } },
  { label: "Missing value", message: { version, updateDataModel: update } },
  { label: "Legacy theme", message: { version, createSurface: { surfaceId, theme: {} } } },
  { label: "Duplicate mixin", message: {
    version, updateComponents: { surfaceId, components: [{ ...title, weight: 1, "@weight": 2 }] },
  } },
  { label: "Unknown key", message: {
    version, createSurface: { surfaceId, components: [{ ...title, text: { "@typo": "/city" } }] },
  } },
];

export function ValidationProbe() {
  const [sample, setSample] = useState(samples[0]);
  const valid = validateAgentToRenderer(sample.message);
  const issue = validateAgentToRenderer.errors?.find(error => error.instancePath);
  return (
    <section className={styles.stores} aria-labelledby="validation-title">
      <h2 id="validation-title"><FileCheck2 size={21} /> A2UI validation</h2>
      <p>Choose an agent message to check against the v1.0 schema.</p>
      <div className={styles.modes}>
        {samples.map(item => (
          <button key={item.label} aria-pressed={item === sample} onClick={() => setSample(item)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className={styles.sample}>
        <output className={styles.toolHeader}>
          <strong>{valid ? "Accepted" : "Rejected"}</strong>
          {issue && <strong>{issue.instancePath.split("/").slice(1).map((part, index) => (
            <span key={index}><wbr />/{part}</span>
          ))}</strong>}
        </output>
        <p>{valid ? "An explicit null deletes the value at /city." : issue?.message}</p>
        <pre className={styles.message}>{JSON.stringify(sample.message, null, 2)}</pre>
      </div>
    </section>
  );
}
