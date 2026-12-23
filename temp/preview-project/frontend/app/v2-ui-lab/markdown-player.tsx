import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { CodeXml, Play, RotateCcw, Square } from "lucide-react";
import styles from "./markdown.module.css";

const sample = `## A morning in Kyoto

Your **Tokyo → Kyoto** ticket is ready. Board at platform \`6\`.

| Stop | Time |
| --- | ---: |
| Tokyo | 09:00 |
| Nagoya | 10:37 |
| Kyoto | 11:08 |

### Before you go

- [x] Reserve seat **12A**
- [ ] Download the [station map](https://www.jr-odekake.net/)

> Use the Hachijo exit for the south side of the station.`;

export interface MarkdownFrame {
  text: string;
  streaming: boolean;
}

const subscribe = () => () => {};

export function MarkdownPlayer({ children }: { children: (frame: MarkdownFrame) => ReactNode }) {
  // Server-rendered controls cannot handle clicks until the lazy renderer hydrates.
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [source, setSource] = useState(sample);
  const [editing, setEditing] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const streaming = cursor !== null;

  useEffect(() => {
    if (!streaming) return;
    const timer = setInterval(() => {
      setCursor(value => value === null || value + 4 >= source.length ? null : value + 4);
    }, 60);
    return () => clearInterval(timer);
  }, [streaming, source.length]);

  return (
    <>
      <div className={styles.toolbar}>
        <button type="button" disabled={!ready} aria-expanded={editing} aria-controls="markdown-source"
          onClick={() => setEditing(!editing)}><CodeXml size={17} />Source</button>
        <button type="button" onClick={() => { setCursor(null); setSource(sample); }} disabled={source === sample && !streaming}>
          <RotateCcw size={15} />Reset sample
        </button>
        <button type="button" disabled={!ready || !source} onClick={() => setCursor(streaming ? null : 0)}>
          {streaming ? <><Square size={14} />Finish</> : <><Play size={15} />Replay</>}
        </button>
      </div>
      <textarea id="markdown-source" className={styles.editor} hidden={!editing} rows={8} spellCheck={false}
        aria-label="Markdown source" value={source} onChange={event => {
          setCursor(null);
          setSource(event.target.value);
        }} />
      {children({ text: cursor === null ? source : source.slice(0, cursor), streaming })}
    </>
  );
}
