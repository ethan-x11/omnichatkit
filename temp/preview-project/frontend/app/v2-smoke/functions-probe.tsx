"use client";

import { useState } from "react";
import { FunctionSquare } from "lucide-react";
import { evaluateBasicFunction, SurfaceDataModel, validateFunctionCall, type A2UIValue } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const examples: Record<string, Record<string, A2UIValue>> = {
  formatString: { value: "${@index(offset:1)}. ${city} · ${formatCurrency(value:fare, currency:'USD')}" },
  "@index": { offset: 1 },
  required: { value: { "@path": "city" } },
  regex: { value: "KY-101", pattern: "^[A-Z]{2}-\\d+$" },
  length: { value: "Kyoto", min: 2, max: 6 },
  numeric: { value: { "@path": "fare" }, max: 1000 },
  email: { value: "traveller@example.org" },
  formatNumber: { value: 1250, decimals: 1 },
  formatCurrency: { value: 1250, currency: "JPY" },
  formatDate: { value: "2026-01-06T03:04:05Z", format: "EEEE, d MMMM yyyy" },
  pluralize: { value: 2, one: "Passenger", other: "Passengers" },
  and: { values: [true, { "@call": "required", args: { value: "" } }] },
  or: { values: [false, true] },
  not: { value: false },
  openUrl: { url: "/v2-ui-lab" },
};

export function FunctionsProbe() {
  const [name, setName] = useState("formatString");
  const [input, setInput] = useState(JSON.stringify(examples.formatString, null, 2));
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const navigation = name === "openUrl";

  async function run() {
    setBusy(true);
    const model = new SurfaceDataModel({ trips: [{ city: "Kyoto", fare: 1250 }] });
    try {
      const call: unknown = { "@call": name, args: JSON.parse(input) };
      if (!validateFunctionCall(call)) throw new Error("Check the function arguments");
      const destination = new URL("/v2-ui-lab", window.location.origin).href;
      if (navigation && call.args?.url === "/v2-ui-lab") call.args.url = destination;
      const value = await evaluateBasicFunction(call, {
        model, template: { path: "/trips", index: 0 }, locale: "en-US", timeZone: "UTC",
        urlPolicy: url => url === destination,
      }, {
        sessionId: "preview",
        isActive: () => navigator.userActivation.isActive,
        open: (url, target, features) => window.open(url, target, features),
      });
      setResult(navigation ? "Opened UI lab" : typeof value === "string" ? value : JSON.stringify(value, null, 2));
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Function failed");
    } finally {
      model.dispose();
      setBusy(false);
    }
  }

  return (
    <section className={styles.stores} aria-labelledby="functions-title">
      <h2 id="functions-title"><FunctionSquare size={21} /> Basic Catalog functions</h2>
      <p>Try a call on the first trip to Kyoto. Its fare is 1,250. Dates use UTC and numbers use US English.</p>
      <select className={styles.functionPicker} aria-label="Function" disabled={busy} value={name}
        onChange={event => {
          setName(event.target.value);
          setInput(JSON.stringify(examples[event.target.value], null, 2));
          setResult("");
        }}>
        {Object.keys(examples).map(key => <option key={key}>{key}</option>)}
      </select>
      <textarea className={styles.formatInput} rows={5} aria-label="JSON arguments" value={input}
        spellCheck={false} disabled={busy} onChange={event => { setInput(event.target.value); setResult(""); }} />
      {navigation && <p>Only the local UI lab can open from this preview.</p>}
      <div className={styles.action}>
        <button disabled={busy} onClick={run}>{navigation ? "Open in new tab" : "Run function"}</button>
      </div>
      <div className={styles.sample}>
        <output className={styles.toolHeader}><strong>{result || "Ready to run"}</strong></output>
      </div>
    </section>
  );
}
