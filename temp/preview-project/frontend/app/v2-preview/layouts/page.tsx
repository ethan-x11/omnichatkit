"use client";

import { Button as BaseButton } from "@base-ui/react/button";
import { ArrowRight, Check, Compass, MessageCircle, TrainFront } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ChatManager, LayoutShell, OmniChatProvider, SessionManager, type ChatDisplayMode, type DockPosition } from "omnichatkit";
import { createOmniChatStore, type TransportAdapter } from "omnichatkit/core";
import { Button, Select } from "omnichatkit/ui";
import "omnichatkit/styles.css";
import styles from "./layouts.module.css";

const modes: Record<ChatDisplayMode, string> = {
  embedded: "Embedded", floating: "Floating", drawer: "Drawer", sheet: "Sheet",
  "inline-drawer": "Inline drawer", "inline-sheet": "Inline sheet",
};

const transport: TransportAdapter = {
  protocol: "custom",
  async *send() {
    yield { type: "text-delta", partId: "answer", delta: "Take the 08:40 Seaside Limited from platform 6. The trip takes 85 minutes." };
    yield { type: "run-finished" };
  },
};

function sampleStore() {
  const store = createOmniChatStore({ instanceId: "layout" });
  store.dispatch({ type: "session/upsert", session: { id: "day", title: "Morning trains", pinned: false,
    tags: [], archived: false, createdAtMs: 1, updatedAtMs: 1, modelId: null, modelParameters: {} } });
  const lines = ["Can I reach the coast before 11?", "Yes. The **08:40 Seaside Limited** arrives at **10:05**. It runs direct from platform 6."];
  lines.forEach((text, index) => store.dispatch({ type: "message/append", message: {
    id: String(index), parentId: index ? "0" : null, sessionId: "day", createdAtMs: index + 1,
    role: index ? "assistant" : "user", parts: [{ id: "text", type: "text", text, isStreaming: false }],
  } }));
  return store;
}

function Ticket() {
  const [saved, setSaved] = useState(false);
  return <div className={styles.ticket}>
    <div className={styles.service}><TrainFront size={18} />Seaside Limited</div>
    <div className={styles.route}><div>Central<strong>08:40</strong></div>
      <ArrowRight aria-hidden /><div>Bay Point<strong>10:05</strong></div></div>
    <p>Direct · 1 h 25 min · Platform 6</p>
    <Button variant="outline" asChild><BaseButton aria-pressed={saved} onClick={() => setSaved(!saved)}>
      {saved && <Check size={16} />} {saved ? "Saved" : "Save trip"}
    </BaseButton></Button>
  </div>;
}

export default function LayoutPreview() {
  const [mode, setMode] = useState<ChatDisplayMode>("embedded");
  const [side, setSide] = useState<DockPosition>("right");
  const [store] = useState(sampleStore);
  const fab = mode === "floating";
  return <>
    <header><div className="bar"><span className="logo"><Compass /></span>
      <strong>Layout lab</strong><Link href="/v2-preview">Provider lab</Link>
    </div></header>
    <main className={styles.main}>
      <OmniChatProvider config={{ transport }} store={store}>
        <div className={styles.controls}>
          <h1>Coastal rail guide</h1>
          <label>Layout<Select value={mode} onChange={event => setMode(event.target.value as ChatDisplayMode)}>
            {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select></label>
          <label>Dock<Select disabled={mode === "embedded"} value={side} onChange={event => setSide(event.target.value as DockPosition)}>
            <option value="left">Left</option><option value="right">Right</option>
            <option value="top">Top</option><option value="bottom">Bottom</option>
          </Select></label>
        </div>
        <div className={styles.stage}>
          <LayoutShell key={mode} mode={mode} dockPosition={side} title="Rail assistant" host={<Ticket />}
            sessions={<SessionManager />} canvas={<Ticket />}
            trigger={<BaseButton aria-label="Open rail assistant"><MessageCircle size={21} aria-hidden />{!fab && "Rail assistant"}</BaseButton>}>
            <ChatManager />
          </LayoutShell>
        </div>
      </OmniChatProvider>
    </main>
  </>;
}
