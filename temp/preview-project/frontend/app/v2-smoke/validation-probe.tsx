"use client";

import { useState } from "react";
import { FileCheck2 } from "lucide-react";
import {
  decodeLiteralKeys, validateAgentToRenderer, validateDynamicValue, validateRendererCapabilities,
} from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const version = "1.0";
const surfaceId = "trip";
const update = { surfaceId, path: "/city" };
const title = { id: "root", component: "Text", text: "Kyoto" };
const local = { catalogId: "trip", components: { 旅程: { properties: {
  都市: { $ref: "common_types.json#/$defs/DynamicString" },
} } } };
const external = { catalogId: "trip", components: { Trip: { $ref: "https://example.org/trip.json" } } };
function capabilities(catalog: object) {
  return { "1.0": { supportedCatalogIds: ["trip"], inlineCatalogs: [catalog] } };
}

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
  { label: "Unicode names", message: capabilities(local), validate: validateRendererCapabilities,
    note: "The component 旅程 and property 都市 use a local shared definition." },
  { label: "Invalid name", message: {
    version, updateComponents: { surfaceId, components: [{ ...title, component: "Trip-card" }] },
  } },
  { label: "External reference", message: capabilities(external), validate: validateRendererCapabilities },
  { label: "Literal keys", message: { "@@path": "/city", details: [{ "@@call": "Kyoto" }] },
    validate: validateDynamicValue, note: "A doubled @ marks a literal key. Decoding removes one @." },
];

export function ValidationProbe() {
  const [sample, setSample] = useState(samples[0]);
  const validate = sample.validate ?? validateAgentToRenderer;
  const valid = validate(sample.message);
  const issue = validate.errors?.find(error => error.instancePath);
  const literal = valid && validate === validateDynamicValue;
  return (
    <section className={styles.stores} aria-labelledby="validation-title">
      <h2 id="validation-title"><FileCheck2 size={21} /> A2UI validation</h2>
      <p>Check a message, catalog or dynamic value against the v1.0 rules.</p>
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
        <p>{valid ? sample.note ?? "An explicit null deletes the value at /city." : issue?.message}</p>
        {literal ? <div className={styles.columns}>
          <div><strong>Wire data</strong><pre className={styles.message}>{JSON.stringify(sample.message, null, 2)}</pre></div>
          <div><strong>Decoded data</strong><pre className={styles.message}>{JSON.stringify(decodeLiteralKeys(sample.message), null, 2)}</pre></div>
        </div> : <pre className={styles.message}>{JSON.stringify(sample.message, null, 2)}</pre>}
      </div>
    </section>
  );
}
