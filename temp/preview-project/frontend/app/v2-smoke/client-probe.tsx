"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Monitor, MousePointerClick, Palette } from "lucide-react";
import { __entry as facade } from "omnichatkit";
import { __entry as ui } from "omnichatkit/ui";
import { __entry as motion } from "omnichatkit/motion";
import "omnichatkit/styles.css";
import styles from "./smoke.module.css";

export function ClientProbe() {
  const [hydrated, setHydrated] = useState(false);
  const [count, setCount] = useState(0);
  useEffect(() => setHydrated(true), []);
  const status = count === 0 ? "Ready to test" : `${count} interaction${count === 1 ? "" : "s"} confirmed`;
  return (
    <section aria-labelledby="client-title">
      <h2 id="client-title"><Monitor size={21} /> Client component</h2>
      <p>Use the button to confirm that React handles input in the browser.</p>
      <ul>
        {[facade, ui, motion].map(entry => (
          <li key={entry}><CheckCircle2 size={17} /><code>{entry}</code></li>
        ))}
        <li><Palette size={17} /><code>omnichatkit/styles.css</code></li>
      </ul>
      <div className={styles.action}>
        <button type="button" disabled={!hydrated} onClick={() => setCount(value => value + 1)}>
          <MousePointerClick size={18} /> Test interaction
        </button>
        <output>{hydrated ? status : "Waiting for JavaScript"}</output>
      </div>
    </section>
  );
}
