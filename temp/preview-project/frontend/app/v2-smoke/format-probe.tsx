"use client";

import { useState } from "react";
import { Braces } from "lucide-react";
import { parseFormatString } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const examples = [
  { name: "Paths", text: "${/traveller/name} · ${item/city}" },
  { name: "Nested call", text: "Fare: ${currency(value: round(value: item/fare), unit: 'USD')}" },
  { name: "Escaped text", text: "Show \\${city} next to ${city}" },
  { name: "Invalid input", text: "Fare: ${round(item/fare)}" },
];

function inspect(text: string) {
  try {
    const parts = parseFormatString(text);
    const count = parts.filter(part => typeof part !== "string").length;
    return { status: count + (count === 1 ? " expression" : " expressions"), parts };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { status: error.message };
  }
}

export function FormatProbe() {
  const [text, setText] = useState(examples[0].text);
  const { status, parts } = inspect(text);
  return (
    <section className={styles.stores} aria-labelledby="format-title">
      <h2 id="format-title"><Braces size={21} /> Format string parser</h2>
      <p>Edit the template to see how it separates text, paths and calls. The parser leaves calls unevaluated.</p>
      <div className={styles.modes}>
        {examples.map(example => (
          <button key={example.name} aria-pressed={text === example.text} onClick={() => setText(example.text)}>
            {example.name}
          </button>
        ))}
      </div>
      <textarea className={styles.formatInput} aria-label="Format template" rows={3} value={text}
        aria-invalid={!parts} aria-describedby="format-status" spellCheck={false}
        onChange={event => setText(event.target.value)} />
      <div className={styles.sample}>
        <output id="format-status" className={styles.toolHeader}><strong>{status}</strong></output>
        {parts && <pre className={styles.message}>{JSON.stringify(parts, null, 2)}</pre>}
      </div>
    </section>
  );
}
