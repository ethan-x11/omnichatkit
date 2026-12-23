"use client";

import Link from "next/link";
import { Input as BaseInput } from "@base-ui/react/input";
import { History, TrainFront } from "lucide-react";
import { useEffect, useState } from "react";
import { ChatManager, OmniChatProvider, SessionManager, useSessions, type OmniChatSlotComponents } from "omnichatkit";
import { Input } from "omnichatkit/ui";
import { createMemorySessionAdapter, type SessionStorageAdapter, type TransportAdapter } from "omnichatkit/core";
import "omnichatkit/styles.css";
import styles from "./sessions.module.css";

const layouts = ["inline-drawer", "inline-sheet", "sheet", "drawer"] as const;
const transport: TransportAdapter = {
  protocol: "custom",
  async *send() {
    yield { type: "text-delta", partId: "answer", delta: "This is a local preview. Try switching between the saved journeys." };
    yield { type: "run-finished" };
  },
};

async function seed() {
  const storage = createMemorySessionAdapter({ now: () => 10 });
  for (const [index, title] of ["Kyoto day trip", "Osaka food tour",
    "Hakone hot springs and a weekend in the mountains near Lake Ashi", "Tokyo by night", "Lake Biwa"].entries()) {
    const session = await storage.create({
      title, tags: [["Rail"], ["Food", "Weekend"], ["Weekend"], [], ["Archive"]][index] ?? [],
      pinned: index === 0, archived: index === 4, modelId: null, modelParameters: {}, createdAtMs: 1, updatedAtMs: 1,
    }, title);
    const user = session.id + "-user";
    const answer = ["Take the **08:20 express** to Kyoto. Start with the bamboo grove before lunch.",
      "Walk from Kuromon Market to **Dotonbori** for takoyaki and okonomiyaki.",
      "Ride the mountain railway to Gora and spend the afternoon at a hot spring.",
      "Start at Shibuya Crossing and finish with a view of the city from the observation deck.",
      "The lakeside cycle route starts near the station."][index];
    await storage.appendMessages(session.id, [
      { id: user, parentId: null, sessionId: session.id, role: "user", createdAtMs: 1,
        parts: [{ type: "text", id: "question", text: "What’s the plan for " + title + "?", isStreaming: false }] },
      { id: session.id + "-reply", parentId: user, sessionId: session.id, role: "assistant", createdAtMs: 2,
        parts: [{ type: "text", id: "answer", text: answer ?? "", isStreaming: false }] },
    ]);
  }
  return storage;
}

const slots = {
  SessionSearch: props => <Input {...props} asChild><BaseInput /></Input>,
  SessionSearchEmpty: ({ query }) => <>No saved trips match “{query}”.</>,
} satisfies Partial<OmniChatSlotComponents>;

function Lab({ storage }: { storage: SessionStorageAdapter }) {
  const [variant, setVariant] = useState<typeof layouts[number]>("inline-drawer");
  const [notice, setNotice] = useState("");
  const { activeSession } = useSessions();

  async function conflict() {
    const { sessions } = await storage.list({ limit: 1 });
    const first = sessions[0];
    if (!first) { setNotice("No active sessions to update."); return; }
    await storage.update(first.id, { title: first.title + " (updated)" });
    setNotice("Simulated a remote edit to “" + first.title + "”.");
  }

  return <>
    <div className={styles.controls}>
      <div role="group" aria-label="Layout">
        {layouts.map(value => <button key={value} aria-pressed={variant === value}
          onClick={() => { setVariant(value); }}>{value.replace("-", " ")}</button>)}
      </div>
      <button onClick={() => { void conflict(); }}>Simulate conflict</button>
    </div>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    <div className={styles.workspace}>
      <SessionManager storage={storage} variant={variant} components={slots} classNames={{ sessionSearchEmpty: styles.empty }} />
      <div className={styles.content}>
        <div className={styles.heading}><TrainFront size={18} aria-hidden />{activeSession?.title ?? "New chat"}</div>
        <ChatManager />
      </div>
    </div>
  </>;
}

export default function SessionPreview() {
  const [storage, setStorage] = useState<SessionStorageAdapter>();
  useEffect(() => {
    let active = true;
    void seed().then(value => { if (active) setStorage(value); });
    return () => { active = false; };
  }, []);
  return <>
    <header><div className="bar">
      <span className="logo"><History size={22} aria-hidden /></span>
      <strong>Session lab</strong>
      <Link href="/v2-preview" className={styles.link}>Provider lab</Link>
    </div></header>
    <main className={styles.main}>
      <div className={styles.title}>
        <h1>Travel conversations</h1>
        <p>Choose a saved trip or start a chat. This local demo resets on refresh.</p>
      </div>
      {storage && <OmniChatProvider config={{ transport, rehydrate: id => storage.get(id) }}><Lab storage={storage} /></OmniChatProvider>}
    </main>
  </>;
}
