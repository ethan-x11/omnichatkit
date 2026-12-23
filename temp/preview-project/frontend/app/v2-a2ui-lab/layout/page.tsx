"use client";

import Link from "next/link";
import { ArrowLeft, Layers, Minus, Plus, TrainFront } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { A2UIMessageProcessor } from "omnichatkit/a2ui";
import { Card, Column, Divider, List, Modal, Row, Tabs, type TemplateScope } from "omnichatkit/a2ui/catalog-basic";
import { OmniMotionProvider } from "omnichatkit/motion";
import { ThemeScope } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import common from "../lab.module.css";
import styles from "./layout.module.css";

const stations = ["Linden Valley", "Pine Ridge", "Summit Pass", "Silver Lake", "Cedar Grove"];
const tabs = [{ title: "Overview", child: "overview" }, { title: "Seat plan", child: "seats" }];

function createTrip() {
  const processor = new A2UIMessageProcessor();
  const surfaceId = "express";
  processor.process({ version: "1.0", createSurface: {
    surfaceId, dataModel: { stops: Array.from({ length: 100 }, (_, i) => stations[i % stations.length]) },
    components: [
      { id: "root", component: "Row", children: ["origin", "rule", "destination"] },
      { id: "origin", component: "Text", text: "Linden Valley", "@weight": 1 },
      { id: "rule", component: "Divider", axis: "vertical" },
      { id: "destination", component: "Text", text: "Summit Pass", "@weight": 1 },
    ],
  } });
  const surface = processor.getSurface(surfaceId);
  if (!surface) throw new Error("Could not load the train itinerary");
  const subscribe = (notify: () => void) => surface.model.subscribe("/stops", notify);
  const getStops = () => surface.model.read("/stops") as readonly string[];
  return { surface, subscribe, getStops };
}

export default function LayoutLab() {
  const [{ surface, subscribe, getStops }] = useState(createTrip);
  const stops = useSyncExternalStore(subscribe, getStops, getStops);
  const [horizontal, setHorizontal] = useState(false);
  const count = stops.length;

  function changeStops(add: boolean) {
    surface.model.update({ path: "/stops", value: add ? [...stops, stations[count % stations.length]] : stops.slice(0, -1) });
  }

  function renderChild(id: string, scope?: TemplateScope): ReactNode {
    switch (id) {
      case "ticket":
        return <Tabs tabs={tabs} renderChild={renderChild} {...{ "@accessibility": { label: "Ticket" } }} />;
      case "overview":
        return <Column renderChild={renderChild} gap={16}>{["service", "route", "line", "details"]}</Column>;
      case "service":
        return <div className={styles.service}><TrainFront size={22} /> Alpine Express</div>;
      case "route":
        return <Card child="summary" renderChild={renderChild} />;
      case "summary":
        return <Row surface={surface} renderChild={renderChild} gap={12}>{["origin", "rule", "destination"]}</Row>;
      case "origin":
      case "destination":
        return <div className={styles.station}><strong>{id === "origin" ? "08:40" : "10:15"}</strong>
          {String(surface.getComponent(id)?.text)}</div>;
      case "rule":
        return <Divider axis="vertical" />;
      case "line":
        return <Divider />;
      case "details":
        return <Modal title="Ticket details" trigger="open" content="terms" renderChild={renderChild} />;
      case "open":
        return <button type="button" className={styles.ticket}>Ticket details</button>;
      case "terms":
        return <div className={styles.terms}>
          <strong>Alpine Express · Coach 4 · Seat 12A</strong>
          <p>Board at Linden Valley ten minutes before departure. Keep this ticket handy for inspection.</p>
          <Link href="/v2-a2ui-lab">View train media</Link>
        </div>;
      case "seats":
        return <label className={styles.preference}>Seat preference
          <input placeholder="Window or aisle" />
        </label>;
      case "stop": {
        if (!scope) throw new Error("Missing stop template scope");
        return <div className={styles.stop}>
          <span>Stop {scope.index + 1}</span>
          <strong>{stops[scope.index]}</strong>
        </div>;
      }
      default:
        throw new Error("Unknown preview component");
    }
  }

  return (
    <>
      <header>
        <div className="bar">
          <span className="logo"><Layers size={22} /></span>
          <strong>A2UI lab</strong>
          <Link className={common.back} href="/v2-a2ui-lab"><ArrowLeft size={16} /> Content and media</Link>
        </div>
      </header>
      <main className={common.main}>
        <h1>Layout and containers</h1>
        <p>Basic Catalog · A2UI 1.0</p>
        <div className={common.toolbar}>
          <label>Direction
            <select value={horizontal ? "horizontal" : "vertical"} onChange={e => { setHorizontal(e.target.value === "horizontal"); }}>
              <option value="vertical">Vertical</option>
              <option value="horizontal">Horizontal</option>
            </select>
          </label>
          <button onClick={() => { changeStops(true); }}><Plus size={16} /> Add a stop</button>
          <button disabled={!count} onClick={() => { changeStops(false); }}><Minus size={16} /> Remove a stop</button>
          <output>{count} stops · {count > 100 ? "Virtualized" : "Full list"}</output>
        </div>
        <OmniMotionProvider instanceId="express">
          <ThemeScope className={common.grid}>
            <section className={common.card}>
              <h2 className={styles.title}>Your ticket</h2>
              <Card child="ticket" renderChild={renderChild} />
            </section>
            <section className={common.card}>
              <h2 className={styles.title}>Route preview</h2>
              <List surface={surface} renderChild={renderChild} direction={horizontal ? "horizontal" : "vertical"}
                {...{ "@accessibility": { label: "Train stops" } }}>
                {{ componentId: "stop", path: "/stops" }}
              </List>
              <p className={styles.hint}>Add a stop to see how lists over 100 items render only the rows near the viewport.</p>
            </section>
          </ThemeScope>
        </OmniMotionProvider>
      </main>
    </>
  );
}
