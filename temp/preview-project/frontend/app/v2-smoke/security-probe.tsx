"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { sanitizeMediaUrl, validateSafePortableRegex } from "omnichatkit/a2ui";
import styles from "./smoke.module.css";

const examples = [
  { name: "Pattern", media: false, text: "^\\d{4}-\\d{2}-\\d{2}$" },
  { name: "Nested repeat", media: false, text: "^(a+)+$" },
  { name: "Media URL", media: true, text: "https://example.org/photos/kyoto.jpg" },
  { name: "SVG data", media: true, text: "data:image/svg+xml,%3Csvg%2F%3E" },
];

function checkPattern(pattern: string) {
  try {
    validateSafePortableRegex(pattern, "");
    return true;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return false;
  }
}

export function SecurityProbe() {
  const [{ text, media }, setExample] = useState(examples[0]);
  const [allowSvg, setAllowSvg] = useState(false);
  const accepted = media ? sanitizeMediaUrl(text, { allowSvg }) !== null : checkPattern(text);
  return (
    <section className={styles.stores} aria-labelledby="security-title">
      <h2 id="security-title"><ShieldCheck size={21} /> Regex and media checks</h2>
      <p>Choose an example or edit the input. These checks never run the pattern or fetch the URL.</p>
      <div className={styles.modes}>
        {examples.map(example => (
          <button key={example.name} aria-pressed={media === example.media && text === example.text}
            onClick={() => { setExample(example); setAllowSvg(false); }}>
            {example.name}
          </button>
        ))}
      </div>
      <textarea className={styles.formatInput} aria-label={media ? "Media source" : "Regex pattern"}
        rows={2} value={text} spellCheck={false} aria-invalid={!accepted} aria-describedby="security-status"
        onChange={event => setExample({ name: "", media, text: event.target.value })} />
      {media && <label className={styles.svgConsent}><input type="checkbox" checked={allowSvg}
        onChange={event => setAllowSvg(event.target.checked)} /> Allow SVG data</label>}
      <div className={styles.sample}>
        <output id="security-status" className={styles.toolHeader}>
          <strong>{media ? (accepted ? "Media allowed" : "Media blocked")
            : (accepted ? "Pattern accepted" : "Pattern blocked · EXPRESSION_ERROR")}</strong>
        </output>
      </div>
    </section>
  );
}
