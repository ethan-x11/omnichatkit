"use client";

import { useEffect, useRef, useState } from "react";
import { Braces, CodeXml, Layers } from "lucide-react";
import {
  ReasoningExtractor, StreamFrameRouter, type NormalizedStreamEvent, type ReasoningStreamEvent,
} from "omnichatkit/core";
import styles from "./smoke.module.css";

const notes = ["Departure at 09:00.", " Journey time of 45 minutes."];
const answer = "The train arrives at 09:45.";
const text = (delta: string) => ({ type: "text-delta", partId: "reply", delta } as const);
const examples: Record<string, NormalizedStreamEvent[]> = {
  inline: [text("<thi"), text("nk>" + notes[0]), text(notes[1]), text("</thi"), text("nk>" + answer)],
  provider: [
    { type: "reasoning-delta", delta: notes[0] },
    { type: "reasoning-delta", delta: notes[1] },
    text(answer),
  ],
};

export function ReasoningProbe() {
  const [ready, setReady] = useState(false);
  const [reply, setReply] = useState("");
  const [part, setPart] = useState<Extract<ReasoningStreamEvent, { type: "reasoning" }>>();
  const cleanup = useRef<() => void>(undefined);
  useEffect(() => {
    setReady(true);
    return () => cleanup.current?.();
  }, []);

  function run(events: NormalizedStreamEvent[]) {
    setReady(false);
    setPart(undefined);
    setReply("");
    const parser = new ReasoningExtractor({ onEvent(event) {
      if (event.type === "reasoning") setPart(event);
      if (event.type === "text-delta") setReply(previous => previous + event.delta);
    } });
    const router = new StreamFrameRouter({ onEvent: event => parser.push(event) });
    let index = 0;
    const timer = window.setInterval(() => {
      router.push(events[index++]);
      if (index === events.length) {
        window.clearInterval(timer);
        router.finish();
        parser.finish();
        cleanup.current = undefined;
        setReady(true);
      }
    }, 240);
    cleanup.current = () => {
      window.clearInterval(timer);
      router.cancel();
    };
  }

  return (
    <section className={styles.stores} aria-labelledby="reasoning-title">
      <h2 id="reasoning-title"><Layers size={21} /> Reasoning extraction</h2>
      <p>Run the same local sample in either format. Expand the timing row to see the notes kept separate from the reply.</p>
      <div className={styles.action}>
        <button type="button" disabled={!ready} onClick={() => run(examples.inline)}>
          <CodeXml size={18} />Run inline tags
        </button>
        <button type="button" disabled={!ready} onClick={() => run(examples.provider)}>
          <Braces size={18} />Run provider events
        </button>
      </div>
      <div className={styles.sample}>
        {part && (
          <details className={styles.notes}>
            <summary>{part.durationMs === null ? "Thinking…" : `Thought for ${(part.durationMs / 1000).toFixed(1)}s`}</summary>
            <p>{part.text}</p>
          </details>
        )}
        <div aria-live="polite">{reply || "Waiting for the reply."}</div>
      </div>
    </section>
  );
}
