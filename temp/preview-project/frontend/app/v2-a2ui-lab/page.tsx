"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Layers } from "lucide-react";
import { AudioPlayer, Icon, Image, Text, Video, type ImageProps } from "omnichatkit/a2ui/catalog-basic";
import { ThemeScope } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import styles from "./lab.module.css";

const fits = ["cover", "contain", "fill", "none", "scaleDown"] as const;
const variants = ["largeFeature", "mediumFeature", "smallFeature", "header", "avatar", "icon"] as const;
const label = (value: string) => ({ "@accessibility": { label: value } });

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
