import "server-only";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, MessagesSquare, Server } from "lucide-react";
import { createOmniChatStore } from "omnichatkit/core";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createA2AAdapter } from "omnichatkit/adapters/a2a";
import { createMCPAdapter } from "omnichatkit/adapters/mcp";
import { createClassicAdapter } from "omnichatkit/adapters/classic";
import { __entry as a2ui } from "omnichatkit/a2ui";
import { __entry as server } from "omnichatkit/server";
import pkg from "../../.yalc/omnichatkit/package.json";
import { ClientProbe, StoreProbe } from "./client-probe";
import { BranchProbe } from "./branch-probe";
import { CacheProbe } from "./cache-probe";
import { StreamProbe } from "./stream-probe";
import { ReasoningProbe } from "./reasoning-probe";
import { ToolProbe } from "./tool-probe";
import { ReconnectProbe } from "./reconnect-probe";
import { SessionProbe } from "./session-probe";
import { ConflictProbe } from "./conflict-probe";
import { AGUIProbe } from "./ag-ui-probe";
import { A2AProbe } from "./a2a-probe";
import { MCPProbe } from "./mcp-probe";
import { ClassicProbe } from "./classic-probe";
import { ValidationProbe } from "./validation-probe";
import { PointerProbe } from "./pointer-probe";
import { SurfaceProbe } from "./surface-probe";
import { ExpressionProbe } from "./expression-probe";
import { FormatProbe } from "./format-probe";
import { SecurityProbe } from "./security-probe";
import { FunctionsProbe } from "./functions-probe";
import { ProcessorProbe } from "./processor-probe";
import { RoutingProbe } from "./routing-probe";
import { CatalogProbe } from "./catalog-probe";
import styles from "./smoke.module.css";

export const metadata = { title: "Import smoke test · OmniChatKit" };

export default function SmokePage() {
  const core = createOmniChatStore({ instanceId: "omnichatkit/core" });
  const adapters = [
    createAGUIAdapter({ url: "/v2-smoke/ag-ui" }),
    createA2AAdapter({ url: "/v2-smoke/a2a" }),
    createMCPAdapter({ url: "/v2-smoke/mcp", toolName: "seats" }),
    createClassicAdapter({ url: "/v2-smoke/classic" }),
  ].map(adapter => "omnichatkit/adapters/" + adapter.protocol);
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
        <Link className={styles.back} href="/v2-a2ui-lab">Explore A2UI content and media</Link>
        <div className={styles.columns}>
          <section aria-labelledby="server-title">
            <h2 id="server-title"><Server size={21} /> Server component</h2>
            <p>These imports render even when JavaScript is disabled.</p>
            <ul>
              {[core.getState().instanceId, a2ui, server, ...adapters].map(entry => (
                <li key={entry}><CheckCircle2 size={17} /><code>{entry}</code></li>
              ))}
            </ul>
          </section>
          <ClientProbe />
          <StoreProbe />
          <BranchProbe />
          <CacheProbe />
          <StreamProbe />
          <ReasoningProbe />
          <ToolProbe />
          <ReconnectProbe />
          <SessionProbe />
          <ConflictProbe />
          <AGUIProbe />
          <A2AProbe />
          <MCPProbe />
          <ClassicProbe />
          <ValidationProbe />
          <PointerProbe />
          <SurfaceProbe />
          <ExpressionProbe />
          <FormatProbe />
          <SecurityProbe />
          <FunctionsProbe />
          <ProcessorProbe />
          <RoutingProbe />
          <CatalogProbe />
        </div>
      </main>
    </>
  );
}
