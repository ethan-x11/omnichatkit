"use client";

import Link from "next/link";
import { Wrench } from "lucide-react";
import { useState } from "react";
import { ToolCallGroup, ToolCallView } from "omnichatkit";
import type { JsonValue, ToolCallRecord } from "omnichatkit/core";
import { ThemeScope } from "omnichatkit/ui";
import { RendererLab } from "./renderer-lab";
import { ApprovalLab } from "./approval-lab";
import "omnichatkit/styles.css";
import styles from "./tools.module.css";

const results: Record<string, JsonValue> = {
  Table: [
    { Departure: "08:10", Train: "Coastal Express", Platform: 4, Seats: 16 },
    { Departure: "08:35", Train: "Harbour Local", Platform: 1, Seats: 38 },
    { Departure: "09:05", Train: "Coastal Express", Platform: 2, Seats: 24 },
  ],
  JSON: { service: { train: "Coastal Express", platform: 4 }, seats: 16, accessible: true },
  Markdown: "### Coastal Express\nBoard at **Platform 4** by *08:05*.\nKeep your ticket ready for inspection.",
  Diff: { kind: "diff", diff: "--- schedule.txt\n+++ schedule.txt\n@@ -1,2 +1,2 @@\n 08:10 Coastal Express\n-Platform 2\n+Platform 4" },
  A2UI: [
    { version: "1.0", createSurface: { surfaceId: "seat" } },
    { version: "1.0", updateComponents: { surfaceId: "seat", components: [
      { id: "root", component: "Card", child: "details" },
      { id: "details", component: "Text", text: "### Seat assignment\nCar 2 · Seat **12A**\nWindow seat on the Coastal Express" },
    ] } },
  ],
};
const states = ["Streaming", "Parallel tools", "Custom renderers", "Large payload", "Approval", "Approval workflow", "Error"];
const args = { from: "Central", to: "Harbour", passengers: 2 };

function parallelCalls(finished: boolean): ToolCallRecord[] {
  const trip = { messageId: "trip", args };
  const fares = { ...trip, toolName: "Fares", id: "fares", startedAtMs: 25 };
  return [
    { ...trip, id: "trains", toolName: "Trains", status: "output-available",
      startedAtMs: 0, durationMs: 340, output: results.Table },
    finished ? { ...fares, status: "output-available", durationMs: 620, output: [
      { Ticket: "Standard", Total: "$32" }, { Ticket: "Flexible", Total: "$48" },
    ] } : { ...fares, status: "executing" },
    { ...trip, id: "seats", toolName: "Seats", status: "output-available",
      startedAtMs: 40, durationMs: 205, output: results.A2UI },
  ];
}

function sample(name: string, step: number): ToolCallRecord {
  const base = { id: name, messageId: "trip", toolName: "find_departures" };
  if (name === "Streaming") {
    if (step < 2) return { ...base, status: "input-streaming",
      argsText: step === 0 ? '{"from":"Central","to":"Har' : '{"from":"Central","to":"Harbour","passengers":' };
    if (step < 4) return { ...base, args, status: step === 2 ? "input-available" : "executing" };
  }
  if (name === "Large payload") return { ...base, status: "input-available",
    args: { ...args, notes: "Window seat requested. ".repeat(1500) + "END" } };
  if (name === "Approval") return { ...base, args, status: "awaiting-approval" };
  if (name === "Error") return { ...base, args, status: "output-error", durationMs: 810,
    error: { message: "The timetable is temporarily unavailable.", code: "offline", recoverable: true } };
  return { ...base, args, status: "output-available", durationMs: 340, output: results[name] ?? results.Table };
}

export default function ToolLab() {
  const [name, setName] = useState("Table");
  const [step, setStep] = useState(0);
  return (
    <>
      <header><div className="bar">
        <span className="logo"><Wrench size={21} /></span>
        <strong>Tool lab</strong>
        <Link href="/v2-preview" className={styles.link}>Provider lab</Link>
      </div></header>
      <main>
        <h1>Departure search</h1>
        <p>Inspect a local tool call from its first argument through to the result.</p>
        <div className={styles.layout}>
          <div className={styles.controls}>
            {[Object.keys(results), states].map((items, index) => (
              <div key={index}>
                <h2>{index ? "Call states" : "Result formats"}</h2>
                <div className={styles.options}>{items.map(item => (
                  <button type="button" key={item} aria-pressed={item === name}
                    onClick={() => { setName(item); setStep(0); }}>{item}</button>
                ))}</div>
              </div>
            ))}
          </div>
          <div className={styles.viewer}>
            {name === "Approval workflow" ? <ApprovalLab /> : name === "Custom renderers" ? <RendererLab /> : <ThemeScope>
              {name === "Parallel tools" ? <ToolCallGroup calls={parallelCalls(step === 1)} />
                : <ToolCallView title="Find departures" call={sample(name, step)} />}
            </ThemeScope>}
            {name === "Parallel tools" && <button type="button" className={styles.next}
              onClick={() => { setStep(1 - step); }}>{step ? "Replay fare search" : "Finish fare search"}</button>}
            {name === "Streaming" && <button type="button" className={styles.next}
              onClick={() => { setStep((step + 1) % 5); }}>{step === 4 ? "Replay" : "Next chunk"}</button>}
          </div>
        </div>
      </main>
    </>
  );
}
