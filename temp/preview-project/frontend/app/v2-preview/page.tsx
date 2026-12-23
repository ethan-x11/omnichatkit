"use client";

import Link from "next/link";
import { Layers, Moon, Sun, TrainFront } from "lucide-react";
import { useContext, useState, useSyncExternalStore } from "react";
import {
  A2UICanvas, OmniChatContext, OmniChatProvider, useA2UISurface, type OmniChatMiddleware,
} from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { Button } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import styles from "./provider.module.css";

const transport = createAGUIAdapter({ url: "/v2-smoke/ag-ui" });
const initial = { Sends: 0, Chunks: 0, Tools: 0, Actions: 0, Errors: 0 };

function Journey() {
  const runtime = useContext(OmniChatContext);
  if (!runtime) throw new Error("Missing journey provider");
  const { store, processor, startStream } = runtime;
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getInitialState);
  const platform = useA2UISurface(processor, "trip")?.dataModel.platform;
  const [status, setStatus] = useState("Ready to load");
  const [busy, setBusy] = useState(false);
  const part = state.messagesById.reply?.parts[0];

  async function load(block: boolean) {
    setBusy(true);
    setStatus("Looking up the journey…");
    try {
      if (!state.activeSessionId) {
        store.dispatch({ type: "session/upsert", session: { id: "demo", title: "Kyoto", pinned: false, archived: false,
          tags: [], createdAtMs: 1, updatedAtMs: 1, modelId: null, modelParameters: {} } });
        store.dispatch({ type: "message/append", message: { id: "reply", sessionId: "demo", parentId: null,
          createdAtMs: 1, role: "assistant", parts: [] } });
      }
      const result = await startStream("reply", { threadId: "demo", runId: crypto.randomUUID(), messages: [],
        forwardedProps: { block } }).done;
      if (result !== "complete") {
        setStatus(block ? "Request blocked" : "Journey unavailable. Try again.");
        return;
      }
      if (!processor.process({ version: "1.0", updateComponents: { surfaceId: "trip", components: [
        { id: "root", component: "Button", child: "label", variant: "primary", action: { event: { name: "platform" } } },
        { id: "label", component: "Text", text: "Check platform" },
      ] } })) throw new Error("Invalid trip");
      setStatus("Journey loaded");
    } catch {
      setStatus("Journey unavailable. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.result} aria-live="polite">
        <TrainFront size={22} aria-hidden />
        <div>{part?.type === "text" ? part.text : status}
          {typeof platform === "string" && <strong>{platform}</strong>}
        </div>
      </div>
      <div className={styles.actions}>
        {status === "Journey loaded" ? <A2UICanvas processor={processor} surfaceId="trip" /> : <>
          <Button disabled={busy} onClick={() => { void load(false); }}>Load journey</Button>
          <Button disabled={busy} variant="outline" onClick={() => { void load(true); }}>Test blocked request</Button>
        </>}
      </div>
    </>
  );
}

function Service({ night = false }: { night?: boolean }) {
  const [counts, setCounts] = useState(initial);
  const [middleware] = useState<OmniChatMiddleware[]>(() => {
    const mark = (key: keyof typeof initial) => { setCounts(prev => ({ ...prev, [key]: prev[key] + 1 })); };
    return [{
      onBeforeSend(request) {
        mark("Sends");
        if (request.forwardedProps?.block) throw new Error("Blocked by local policy");
      },
      onStreamChunk() { mark("Chunks"); },
      onToolInvoke() { mark("Tools"); },
      onA2UIAction() { mark("Actions"); },
      onError() { mark("Errors"); },
    }];
  });
  const title = night ? "Night service" : "Day service";
  const Icon = night ? Moon : Sun;
  return (
    <section className={styles.panel} aria-label={title}>
      <OmniChatProvider config={{ transport, middleware, theme: night ? "dark" : "light", motionPreset: night ? "minimal" : "fluid" }}>
        <h2><Icon size={20} aria-hidden />{title}</h2>
        <Journey />
        <dl aria-label="Middleware counts">
          {Object.entries(counts).map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
        </dl>
      </OmniChatProvider>
    </section>
  );
}

export default function ProviderPreview() {
  return (
    <>
      <header><div className="bar">
        <span className="logo"><Layers size={22} /></span>
        <strong>Provider lab</strong>
        <Link href="/v2-a2ui-lab" className={styles.link}>A2UI lab</Link>
      </div></header>
      <main>
        <h1>Two independent chats</h1>
        <p>Load a journey or block a request. Only the selected chat should change.</p>
        <div className={styles.pair}><Service /><Service night /></div>
      </main>
    </>
  );
}
