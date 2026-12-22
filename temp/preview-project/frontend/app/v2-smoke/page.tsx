import "server-only";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, MessagesSquare, Server } from "lucide-react";
import { __entry as core } from "omnichatkit/core";
import { __entry as a2ui } from "omnichatkit/a2ui";
import { __entry as server } from "omnichatkit/server";
import pkg from "../../.yalc/omnichatkit/package.json";
import { ClientProbe } from "./client-probe";
import styles from "./smoke.module.css";

export const metadata = { title: "Import smoke test · OmniChatKit" };

export default function SmokePage() {
  return (
    <>
      <header>
        <div className="bar">
          <span className="logo"><MessagesSquare size={22} /></span>
          <strong>OmniChatKit</strong>
          <span className="version">v{pkg.version}</span>
          <span className="local">Local package · yalc</span>
        </div>
      </header>
      <main className={styles.main}>
        <Link className={styles.back} href="/"><ArrowLeft size={16} /> Package explorer</Link>
        <h1>Import smoke test</h1>
        <p>Check how Next.js loads the local package on the server and in the browser.</p>
        <div className={styles.columns}>
          <section aria-labelledby="server-title">
            <h2 id="server-title"><Server size={21} /> Server component</h2>
            <p>These imports render even when JavaScript is disabled.</p>
            <ul>
              {[core, a2ui, server].map(entry => (
                <li key={entry}><CheckCircle2 size={17} /><code>{entry}</code></li>
              ))}
            </ul>
          </section>
          <ClientProbe />
        </div>
      </main>
    </>
  );
}
