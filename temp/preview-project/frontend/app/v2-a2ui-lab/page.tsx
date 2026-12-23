"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Layers, TrainFront } from "lucide-react";
import { A2UICanvas, useA2UICatalog, useA2UISurface } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { A2UIMessageProcessor, CatalogRegistry } from "omnichatkit/a2ui";
import { AudioPlayer, basicCatalog, Icon, Image, Text, Video, type ImageProps } from "omnichatkit/a2ui/catalog-basic";
import { OmniMotionProvider } from "omnichatkit/motion";
import { ThemeScope } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import styles from "./lab.module.css";

const fits = ["cover", "contain", "fill", "none", "scaleDown"] as const;
const variants = ["largeFeature", "mediumFeature", "smallFeature", "header", "avatar", "icon"] as const;
const label = (value: string) => ({ "@accessibility": { label: value } });

function createBoard() {
  const registry = new CatalogRegistry([basicCatalog]);
  const transport = createAGUIAdapter({ url: "/v2-smoke/ag-ui" });
  const processor = new A2UIMessageProcessor({ registry, transport });
  const created = processor.process({ version: "1.0", createSurface: {
    surfaceId: "trip",
    dataModel: { train: "Alpine Express", departure: "08:40", question: "Which platform for the Alpine Express?" },
    components: [
      { id: "root", component: "Button", child: "label", variant: "primary", action: { event: {
        name: "checkPlatform", userMessage: { "@path": "/question" },
        context: { train: { "@path": "/train" }, departure: { "@path": "/departure" } },
      } } },
      { id: "label", component: "Text", text: "Check platform" },
    ],
  } });
  if (!created) throw new Error("Could not initialize departure board");
  return { processor, registry };
}

function DepartureBoard() {
  const [{ processor, registry }] = useState(createBoard);
  const trip = useA2UISurface(processor, "trip");
  const catalog = useA2UICatalog(registry, trip?.surface.catalogId);
  const { train, departure, platform } = trip?.dataModel ?? {};
  return (
    <section className={styles.board} aria-label="Departure board">
      <div className={styles.service}>
        <TrainFront aria-hidden />
        <div>
          <span className={styles.tag}>{catalog?.catalogId === basicCatalog.catalogId && "Basic Catalog · "}AG-UI</span>
          <h2>{typeof departure === "string" && departure} · {typeof train === "string" && train}</h2>
        </div>
      </div>
      <strong aria-live="polite">{typeof platform === "string" ? platform : "Awaiting platform"}</strong>
      <OmniMotionProvider instanceId="departures">
        <A2UICanvas processor={processor} surfaceId="trip" title="Platform lookup" />
      </OmniMotionProvider>
    </section>
  );
}

export default function CatalogLab() {
  const [fit, setFit] = useState<NonNullable<ImageProps["fit"]>>("cover");
  const [variant, setVariant] = useState<NonNullable<ImageProps["variant"]>>("largeFeature");
  const [blocked, setBlocked] = useState(false);
  return (
    <>
      <header>
        <div className="bar">
          <span className="logo"><Layers size={22} /></span>
          <strong>A2UI lab</strong>
          <Link className={styles.back} href="/v2-smoke"><ArrowLeft size={16} /> Smoke test</Link>
        </div>
      </header>
      <main className={styles.main}>
        <h1>Content and media</h1>
        <p>Basic Catalog · A2UI 1.0</p>
        <Link className={styles.back} href="/v2-a2ui-lab/layout">Explore layout and containers</Link>
        <Link className={styles.back} href="/v2-a2ui-lab/controls">Explore interactive controls</Link>
        <Link className={styles.back} href="/v2-a2ui-lab/canvas">Explore the surface canvas</Link>
        <div className={styles.toolbar}>
          <label>Image fit
            <select value={fit} onChange={event => { setFit(event.target.value as typeof fit); }}>
              {fits.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>Variant
            <select value={variant} onChange={event => { setVariant(event.target.value as typeof variant); }}>
              {variants.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <button onClick={() => { setBlocked(!blocked); }}>{blocked ? "Restore media" : "Test blocked URLs"}</button>
          <output>{blocked ? "Unsafe sources blocked" : "Local samples"}</output>
        </div>
        <ThemeScope className={styles.grid}>
          <DepartureBoard />
          <section className={styles.card}>
            <span className={styles.tag}>Image · Text · Icon</span>
            <div className={styles.frame}>
              <Image url={blocked ? "file:///pass.png" : "/catalog/pass.png"} variant={variant} fit={fit}
                {...label("Train over a mountain lake")} />
              {blocked && <span>Image blocked</span>}
            </div>
            <Text text="## The Alpine Express" />
            <Text text="Take the **lakeside route** through the high passes, with a stop at the summit." />
            <div className={styles.note}>
              <Icon name="call" {...label("Call the station")} />
              <Text variant="caption" text="Station information · Extension 42" />
            </div>
          </section>
          <section className={styles.card}>
            <span className={styles.tag}>Video · AudioPlayer</span>
            <div className={styles.frame}>
              <Video url={blocked ? "blob:crossing" : "/catalog/crossing.webm"}
                posterUrl={blocked ? "file:///dusk.png" : "/catalog/dusk.png"} {...label("Crossing the viaduct at dusk")} />
              {blocked && <span>Video blocked</span>}
            </div>
            <Text text="## At the platform" />
            <Text variant="caption" text="Departure chime · 3 seconds" />
            <AudioPlayer url={blocked ? "javascript:void(0)" : "/catalog/chime.wav"} description="Departure chime" />
            {blocked && <span>Audio blocked</span>}
          </section>
        </ThemeScope>
      </main>
    </>
  );
}
