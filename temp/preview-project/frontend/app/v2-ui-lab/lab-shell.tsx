import Link from "next/link";
import { ArrowLeft, MessagesSquare } from "lucide-react";
import "omnichatkit/styles.css";
import { ThemeLab } from "./theme-lab";
import styles from "./lab.module.css";

export function LabShell({ forms = false }: { forms?: boolean }) {
  return (
    <>
      <header>
        <div className={styles.bar}>
          <span className="logo"><MessagesSquare size={22} /></span>
          <strong>OmniChatKit</strong>
          <span className={styles.divider}>/</span>
          <span className={styles.lab}>UI lab</span>
          <nav className={styles.examples} aria-label="UI examples">
            <Link href="/v2-ui-lab" aria-current={forms ? undefined : "page"}>Tickets</Link>
            <Link href="/v2-ui-lab/forms" aria-current={forms ? "page" : undefined}>Forms</Link>
          </nav>
          <Link href="/"><ArrowLeft size={16} /> Package explorer</Link>
        </div>
      </header>
      <main className={styles.main}>
        <ThemeLab forms={forms} />
      </main>
    </>
  );
}
