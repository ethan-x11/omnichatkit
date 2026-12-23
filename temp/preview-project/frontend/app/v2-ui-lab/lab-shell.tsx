import Link from "next/link";
import { ArrowLeft, MessagesSquare } from "lucide-react";
import "omnichatkit/styles.css";
import { ThemeLab, type LabExample } from "./theme-lab";
import styles from "./lab.module.css";

export function LabShell({ example = "tickets" }: { example?: LabExample }) {
  return (
    <>
      <header>
        <div className={styles.bar}>
          <span className="logo"><MessagesSquare size={22} /></span>
          <strong>OmniChatKit</strong>
          <span className={styles.divider}>/</span>
          <span className={styles.lab}>UI lab</span>
          <nav className={styles.examples} aria-label="UI examples">
            <Link href="/v2-ui-lab" aria-current={example === "tickets" ? "page" : undefined}>Tickets</Link>
            <Link href="/v2-ui-lab/forms" aria-current={example === "forms" ? "page" : undefined}>Forms</Link>
            <Link href="/v2-ui-lab/surfaces" aria-current={example === "surfaces" ? "page" : undefined}>Surfaces</Link>
            <Link href="/v2-ui-lab/overlays" aria-current={example === "overlays" ? "page" : undefined}>Overlays</Link>
            <Link href="/v2-ui-lab/navigation" aria-current={example === "navigation" ? "page" : undefined}>Navigation</Link>
            <Link href="/v2-ui-lab/markdown" aria-current={example === "markdown" ? "page" : undefined}>Markdown</Link>
            <Link href="/v2-ui-lab/motion" aria-current={example === "motion" ? "page" : undefined}>Motion</Link>
          </nav>
          <Link href="/"><ArrowLeft size={16} /> Package explorer</Link>
        </div>
      </header>
      <main className={styles.main}>
        <ThemeLab example={example} />
      </main>
    </>
  );
}
