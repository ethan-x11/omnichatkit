"use client";

import { useEffect, useId, useState } from "react";
import dynamic from "next/dynamic";
import {
  Check, Columns3, Contrast, Copy, Moon, RotateCcw, Sparkles, Square, Sun, Ticket, TrainFront,
} from "lucide-react";
import { MarkdownView, ThemeScope, type AccentSeed, type Theme } from "omnichatkit/ui";
import { RailScene } from "./rail-scene";
import { TripPreferences } from "./trip-preferences";
import { TripUpdates } from "./trip-updates";
import { TripOverlays } from "./trip-overlays";
import { TripNavigation } from "./trip-navigation";
import { MarkdownPlayer, type MarkdownFrame } from "./markdown-player";
import markdown from "./markdown.module.css";
import styles from "./lab.module.css";

const MotionTrip = dynamic(() => import("./motion-trip"));

const examples = {
  tickets: ["Theme playground", "Adjust the accent color to see how it looks across themes."],
  forms: ["Form controls", "Try trip preferences in each theme. Changes stay in this preview."],
  surfaces: ["Surfaces and feedback", "Preview a loading state or send a test notification in any theme."],
  overlays: ["Overlays", "Open a travel tool or hover over Tooltip. Press Escape to dismiss."],
  navigation: ["Navigation and commands", "Find a stop or use the trip menu to explore the route."],
  markdown: ["Streaming Markdown", "Edit the source or replay the sample to watch it render across themes."],
  motion: ["Motion playground", "Advance each train independently. The marker follows your device’s motion preference."],
} as const;

export type LabExample = keyof typeof examples;

const themes = [
  { id: "light", name: "Light", icon: Sun },
  { id: "dark", name: "Dark", icon: Moon },
  { id: "high-contrast", name: "High contrast", icon: Contrast },
] as const;

const swatches = [
  { name: "Blue", accentHue: 255, accentChroma: 0.14 },
  { name: "Violet", accentHue: 285, accentChroma: 0.18 },
  { name: "Pink", accentHue: 340, accentChroma: 0.16 },
  { name: "Orange", accentHue: 48, accentChroma: 0.16 },
  { name: "Green", accentHue: 150, accentChroma: 0.14 },
  { name: "Teal", accentHue: 195, accentChroma: 0.12 },
] as const;

function CopyTheme({ theme, seed }: { theme: Theme; seed: AccentSeed }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    const code = `<ThemeScope theme="${theme}" seed={{ accentHue: ${seed.accentHue}, accentChroma: ${seed.accentChroma} }}>
  {/* Chat content */}
</ThemeScope>`;
    try {
      await navigator.clipboard.writeText(code);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed");
    }
  }

  return (
    <button className={styles.copy} type="button" aria-label="Copy theme code" title="Copy theme code" onClick={copy}>
      <span aria-live="polite">{feedback}</span>
      {feedback === "Copied" ? <Check size={17} /> : <Copy size={17} />}
    </button>
  );
}

function Preview({ theme, seed, example, frame }: {
  theme: typeof themes[number]; seed: AccentSeed; example: LabExample; frame?: MarkdownFrame;
}) {
  const [expanded, setExpanded] = useState(false);
  const heading = useId();
  const details = useId();
  const Icon = theme.icon;
  return (
    <ThemeScope className={styles.chat} theme={theme.id} seed={seed} role="region" aria-labelledby={heading}>
      <div className={styles.top}>
        <h2 id={heading}><Icon size={19} />{theme.name}</h2>
        <CopyTheme theme={theme.id} seed={seed} />
      </div>
      {example === "forms" && <TripPreferences theme={theme.id} />}
      {example === "surfaces" && <TripUpdates theme={theme.id} />}
      {example === "overlays" && <TripOverlays theme={theme.id} />}
      {example === "navigation" && <TripNavigation theme={theme.id} />}
      {example === "motion" && <MotionTrip theme={theme.id} />}
      {frame && <div className={markdown.message}>
        <div className={markdown.scene}><RailScene theme={theme.id} /></div>
        <MarkdownView streaming={frame.streaming} aria-busy={frame.streaming}>{frame.text}</MarkdownView>
      </div>}
      {example === "tickets" && <div className={styles.conversation}>
        <div className={styles.question}>Show my trip to Kyoto</div>
        <div className={styles.reply}>
          <span className={styles.avatar}><Sparkles size={16} /></span>
          <span>Here’s your ticket for tomorrow.</span>
        </div>
        <div className={styles.ticket}>
          <RailScene theme={theme.id} />
          <div className={styles.info}>
            <div className={styles.route}>
              <div><strong>09:00</strong>Tokyo</div>
              <span><TrainFront size={18} aria-label="Train to" /></span>
              <div><strong>11:08</strong>Kyoto</div>
            </div>
            <div id={details} hidden={!expanded} className={styles.details}>
              {expanded && <><span>Platform 4</span><span>Car 2</span><span>Seat 12A</span></>}
            </div>
            <button className={styles.action} type="button" aria-expanded={expanded} aria-controls={details}
              onClick={() => setExpanded(!expanded)}>
              <Ticket size={18} />{expanded ? "Hide ticket" : "View ticket"}
            </button>
          </div>
        </div>
      </div>}
    </ThemeScope>
  );
}

export function ThemeLab({ example }: { example: LabExample }) {
  const [title, description] = examples[example];
  const [seed, setSeed] = useState<AccentSeed>(swatches[0]);
  const [single, setSingle] = useState(false);
  const [selected, setSelected] = useState<Theme>("light");
  const { accentHue, accentChroma } = seed;
  const previews = (frame?: MarkdownFrame) => (
    <div className={single ? styles.single : styles.comparison}>
      {themes.filter(theme => !single || theme.id === selected).map(theme => (
        <Preview key={theme.id} theme={theme} seed={seed} example={example} frame={frame} />
      ))}
    </div>
  );
  return (
    <>
      <div className={styles.intro}>
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className={styles.segment} role="group" aria-label="Preview layout">
          <button type="button" aria-pressed={!single} onClick={() => setSingle(false)}><Columns3 size={16} />Compare</button>
          <button type="button" aria-pressed={single} onClick={() => setSingle(true)}><Square size={16} />Single</button>
        </div>
      </div>
      <div className={styles.controls} role="group" aria-label="Accent settings">
        <div className={styles.palette}>
          <strong>Accent color</strong>
          <div className={styles.swatches}>
            {swatches.map(color => {
              const active = color.accentHue === accentHue && color.accentChroma === accentChroma;
              return (
                <button key={color.name} type="button" title={color.name} aria-label={color.name} aria-pressed={active}
                  onClick={() => setSeed(color)}>
                  <span style={{ background: `oklch(0.58 ${color.accentChroma} ${color.accentHue})` }}>
                    {active && <Check size={15} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <label className={styles.slider}>
          <span>Hue <b>{accentHue}°</b></span>
          <input type="range" aria-label="Hue" min="0" max="359" value={accentHue} aria-valuetext={accentHue + " degrees"}
            onChange={event => setSeed({ ...seed, accentHue: event.target.valueAsNumber })} />
        </label>
        <label className={styles.slider}>
          <span>Chroma <b>{accentChroma.toFixed(2)}</b></span>
          <input type="range" aria-label="Chroma" min="0" max="0.24" step="0.01" value={accentChroma}
            style={{ backgroundImage: `linear-gradient(to right, oklch(.72 0 0), oklch(.62 .24 ${accentHue}))` }}
            onChange={event => setSeed({ ...seed, accentChroma: event.target.valueAsNumber })} />
        </label>
        <button type="button" className={styles.reset} onClick={() => setSeed(swatches[0])}>
          <RotateCcw size={15} />Reset
        </button>
      </div>
      {single && (
        <div className={styles.segment} role="group" aria-label="Preview theme">
          {themes.map(({ id, name, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={selected === id} onClick={() => setSelected(id)}>
              <Icon size={16} />{name}
            </button>
          ))}
        </div>
      )}
      {example === "markdown" ? <MarkdownPlayer>{previews}</MarkdownPlayer> : previews()}
    </>
  );
}
