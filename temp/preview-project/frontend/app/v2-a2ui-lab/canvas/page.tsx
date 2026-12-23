"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Clock3, Layers, TrainFront } from "lucide-react";
import { A2UICanvas } from "omnichatkit";
import { A2UIMessageProcessor, CatalogRegistry } from "omnichatkit/a2ui";
import { basicCatalog } from "omnichatkit/a2ui/catalog-basic";
import { OmniMotionProvider } from "omnichatkit/motion";
import { ThemeScope } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import common from "../lab.module.css";
import styles from "./canvas.module.css";

const modes = ["Inline", "Docked", "Modal", "Tabs"] as const;
const ticket = { id: "root", component: "Column", children: ["route", "time", "rule", "name", "seat", "quiet"] };
const simulation = {
  catalogId: "urn:preview:train",
  schema: { components: { TicketFailure: {} } },
  components: { TicketFailure: () => { throw new TypeError("Simulated ticket renderer failure"); } },
};
const trips = [
  { surfaceId: "outbound", title: "Outbound", route: "Linden Valley to Summit Pass", time: "08:40", name: "Sam Rivera" },
  { surfaceId: "return", title: "Return", route: "Summit Pass to Linden Valley", time: "17:20", name: "Lin Chen" },
];

function createWorkspace() {
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog, simulation]) });
  for (const { surfaceId, route, name, time } of trips) {
    const created = processor.process({ version: "1.0", createSurface: {
      surfaceId, dataModel: { name, quiet: false, seats: ["Window"], departure: time },
      components: [
        ticket,
        { id: "route", component: "Text", text: "**" + route + "**" },
        { id: "time", component: "Text", text: { "@call": "formatString", args: { value: "Departure · ${/departure}" } },
          "@accessibility": { live: "polite" } },
        { id: "rule", component: "Divider" },
        { id: "name", component: "TextField", label: "Passenger", value: { "@path": "/name" } },
        { id: "seat", component: "ChoicePicker", displayStyle: "chips", label: "Seat",
          options: ["Window", "Aisle"].map(label => ({ label, value: label })), value: { "@path": "/seats" } },
        { id: "quiet", component: "CheckBox", label: "Quiet coach", value: { "@path": "/quiet" } },
      ],
    } });
    if (!created) throw new Error("Could not load train surface");
  }
  return processor;
}

export default function CanvasLab() {
  const [processor] = useState(createWorkspace);
  const [mode, setMode] = useState<typeof modes[number]>("Docked");
  const [later, setLater] = useState(false);
  const [scenario, setScenario] = useState<"ready" | "loading" | "failed">("ready");
  const surfaceId = "outbound";

  function showTicket() {
    if (!processor.process({ version: "1.0", updateComponents: { surfaceId, components: [ticket] } })) {
      throw new Error("Could not restore the outbound ticket");
    }
    setScenario("ready");
  }

  function delayTicket() {
    const current = processor.getSurface(surfaceId);
    if (!current) throw new Error("Missing outbound ticket");
    // Replay the preview's creation frame with the same edits, withholding only the root.
    const dataModel = current.model.getSnapshot();
    const components = ticket.children.map(id => current.getComponent(id));
    if (!processor.process({ version: "1.0", deleteSurface: { surfaceId } }) ||
        !processor.process({ version: "1.0", createSurface: { surfaceId, dataModel, components } })) {
      throw new Error("Could not stage the outbound ticket");
    }
    setScenario("loading");
  }

  function failTicket() {
    const broken = { id: "root", component: "TicketFailure", "@catalogId": simulation.catalogId };
    if (!processor.process({ version: "1.0", updateComponents: { surfaceId, components: [broken] } })) {
      throw new Error("Could not simulate a renderer failure");
    }
    setScenario("failed");
  }

  const shared = { processor, surfaceId, title: "Outbound ticket", onReloadSurface: showTicket };
  const message = (
    <div className={styles.conversation}>
      <h2><TrainFront size={21} aria-hidden /> Alpine Express</h2>
      <div className={styles.question}>Can I take the morning train to Summit Pass?</div>
      <p>Yes. The direct train takes 1 hour 35 minutes. You can edit your ticket here.</p>
      <div className={styles.times}>
        <Clock3 size={18} aria-hidden /> {later ? "10:10" : "08:40"}
        <ArrowRight size={18} aria-hidden /> {later ? "11:45" : "10:15"}
      </div>
      <button className={styles.change} onClick={() => {
        if (!processor.process({ version: "1.0", updateDataModel: {
          surfaceId: shared.surfaceId, path: "/departure", value: later ? "08:40" : "10:10",
        } })) throw new Error("Could not update departure");
        setLater(!later);
      }}>{later ? "Restore departure" : "Take a later train"}</button>
      {mode === "Inline" && <A2UICanvas {...shared} mode="inline" />}
      {mode === "Modal" && <A2UICanvas {...shared} mode="modal" trigger="Open ticket" />}
    </div>
  );

  return (
    <>
      <header>
        <div className="bar">
          <span className="logo"><Layers size={22} /></span>
          <strong>A2UI lab</strong>
          <Link className={common.back} href="/v2-a2ui-lab"><ArrowLeft size={16} /> Catalog</Link>
        </div>
      </header>
      <main className={common.main}>
        <h1>Surface canvas</h1>
        <p>Switch layouts and edit a ticket. Each trip keeps its own details.</p>
        <div className={styles.toolbar}>
          <div className={styles.modes} role="group" aria-label="Canvas layout">
            {modes.map(option => <button type="button" key={option} aria-pressed={option === mode}
              onClick={() => { setMode(option); }}>{option}</button>)}
          </div>
          <div className={styles.simulate} role="group" aria-label="Outbound ticket simulation">
            <button type="button" onClick={scenario === "loading" ? showTicket : delayTicket}>
              {scenario === "loading" ? "Deliver ticket" : "Simulate loading"}
            </button>
            <button type="button" disabled={scenario === "failed"} onClick={failTicket}>Simulate error</button>
          </div>
        </div>
        <OmniMotionProvider instanceId="canvas">
          <ThemeScope className={styles.workspace}>
            {mode === "Docked" ? (
              <A2UICanvas {...shared} mode="docked">{message}</A2UICanvas>
            ) : mode === "Tabs" ? (
              <A2UICanvas mode="tabs" title="Train tickets" processor={processor} surfaces={trips} onReloadSurface={showTicket} />
            ) : message}
          </ThemeScope>
        </OmniMotionProvider>
      </main>
    </>
  );
}
