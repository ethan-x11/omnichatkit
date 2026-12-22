"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, Play } from "lucide-react";
import { StreamFrameRouter } from "omnichatkit/core";
import styles from "./smoke.module.css";

const bursts = [
  ["The", " morning", " train"],
  [" leaves", " at", " nine"],
  [" from", " platform", " four."],
  [" Sit", " on", " the"],
  [" left", " for", " a"],
  [" view", " of", " the"],
  [" lake", " at", " sunrise."],
];
const initial = { text: "", deltas: 0, updates: 0, first: "", rate: "" };

export function StreamProbe() {
  const [sample, setSample] = useState(initial);
  const [phase, setPhase] = useState<"loading" | "ready" | "running" | "complete">("loading");
  const cleanup = useRef<() => void>(undefined);
  useEffect(() => {
    setPhase("ready");
    return () => cleanup.current?.();
  }, []);

  function run() {
    setPhase("running");
    setSample(initial);
    const router = new StreamFrameRouter({
      onEvent(event) {
        if (event.type === "text-delta") {
          setSample(prev => ({ ...prev, text: prev.text + event.delta, updates: prev.updates + 1 }));
        }
      },
      telemetry: {
        startSpan: () => ({ end() {} }),
        recordMetric(name, value) {
          if (name === "chat.stream.ttft_ms") setSample(prev => ({ ...prev, first: value.toFixed(1) + " ms" }));
          if (name === "chat.stream.tokens_per_sec") setSample(prev => ({ ...prev, rate: value.toFixed(1) }));
        },
      },
    });
    let index = 0;
    const timer = window.setInterval(() => {
      const burst = bursts[index++];
      if (!burst) {
        window.clearInterval(timer);
        router.finish();
        cleanup.current = undefined;
        setPhase("complete");
        return;
      }
      setSample(prev => ({ ...prev, deltas: prev.deltas + burst.length }));
      for (const delta of burst) router.push({ type: "text-delta", partId: "reply", delta, tokenCount: 1 });
    }, 160);
    cleanup.current = () => {
      window.clearInterval(timer);
      router.cancel();
    };
  }

  return (
    <section className={styles.stores} aria-labelledby="stream-title">
      <h2 id="stream-title"><Activity size={21} /> Stream batching</h2>
      <p>Each burst sends three sample tokens. Watch them appear in a single text update.</p>
      <div className={styles.sample}>
        <div aria-live="polite" aria-busy={phase === "running"}>{sample.text || "Waiting for the local sample."}</div>
        <dl>
          <div><dt>Tokens received</dt><dd>{sample.deltas}</dd></div>
          <div><dt>Text updates</dt><dd>{sample.updates}</dd></div>
          <div><dt>First text</dt><dd>{sample.first || "—"}</dd></div>
          <div><dt>Tokens per second</dt><dd>{sample.rate || "—"}</dd></div>
        </dl>
      </div>
      <div className={styles.action}>
        <button type="button" disabled={phase === "loading" || phase === "running"} onClick={run}>
          <Play size={16} />{phase === "running" ? "Streaming…" : phase === "complete" ? "Replay sample" : "Run sample"}
        </button>
      </div>
    </section>
  );
}
