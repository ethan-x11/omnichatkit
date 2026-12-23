"use client";

import { useEffect, useState } from "react";
import { Tickets } from "lucide-react";
import { evaluateCheckRule, evaluateDynamic, SurfaceDataModel, type ExpressionContext } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const tickets = [
  { city: "Kyoto", price: 45, available: "TRUE", services: ["Rail", "Bus"] },
  { city: "Osaka", price: 32, available: "false", services: ["Rail"] },
  { city: "Nara", price: 28, available: "true", services: ["Bus"] },
];
const binding = (path: string) => ({ "@path": path });

async function evaluateTicket(index: number) {
  const context: ExpressionContext = {
    model: new SurfaceDataModel({ tickets, currency: "USD" }),
    template: { path: "/tickets", index },
    call({ name, args }) {
      if (name !== "checkTicket") throw new Error("Unknown ticket check");
      if (args.city === "Nara") throw new Error("Ticket service offline");
      return { valid: args.available === true };
    },
  };
  const [city, fare, currency, available, services] = await Promise.all([
    evaluateDynamic("string", binding("city"), context),
    evaluateDynamic("number", binding("price"), context),
    evaluateDynamic("string", binding("/currency"), context),
    evaluateDynamic("boolean", binding("available"), context),
    evaluateDynamic("stringList", binding("services"), context),
  ]);
  const check = await evaluateCheckRule({
    condition: { "@call": "checkTicket", args: { city: binding("city"), available } },
    message: "Sold out",
  }, context);
  return { city, fare, currency, available, services, check };
}

type Result = Awaited<ReturnType<typeof evaluateTicket>>;

export function ExpressionProbe() {
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    evaluateTicket(index).then(value => {
      if (active) setResult(value);
    }, () => {
      if (active) setError("Could not evaluate this ticket.");
    });
    return () => { active = false; };
  }, [index]);

  return (
    <section className={styles.stores} aria-labelledby="expression-title">
      <h2 id="expression-title"><Tickets size={21} /> A2UI expressions</h2>
      <p>Choose a sample ticket to resolve its fields and run a local availability check. Nara simulates a service error.</p>
      <div className={styles.modes}>
        {tickets.map((ticket, i) => (
          <button key={ticket.city} aria-pressed={i === index} onClick={() => {
            if (index === i) return;
            setResult(undefined);
            setError("");
            setIndex(i);
          }}>{ticket.city}</button>
        ))}
      </div>
      <div className={styles.sample} aria-live="polite">
        {result ? <>
          <div className={styles.toolHeader}>
            <strong>{result.city} · {result.check.valid ? "Available" : result.check.message}</strong>
            <code>{result.check.code ?? "/tickets/" + index}</code>
          </div>
          <dl>
            <div><dt>Fare</dt><dd>{result.fare} {result.currency}</dd></div>
            <div><dt>Services</dt><dd>{result.services?.join(", ")}</dd></div>
            <div><dt>Source string</dt><dd>“{tickets[index].available}”</dd></div>
            <div><dt>Boolean</dt><dd>{String(result.available)}</dd></div>
          </dl>
        </> : <p>{error || "Checking ticket…"}</p>}
      </div>
    </section>
  );
}
