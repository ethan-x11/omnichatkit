"use client";

import Link from "next/link";
import { Button as BaseButton } from "@base-ui/react/button";
import { MessageSquareText, SlidersHorizontal, TrainFront, UserRound } from "lucide-react";
import { useState } from "react";
import { ChatManager, ModelSelector, OmniChatProvider, useChatStore, useModelSelection, type ModelSelectorProps, type OmniChatSlotComponents } from "omnichatkit";
import { Button, VoiceInput } from "omnichatkit/ui";
import { createOmniChatStore, type ModelDefinition, type TransportAdapter } from "omnichatkit/core";
import "omnichatkit/styles.css";
import styles from "./chat.module.css";

const models: ModelDefinition[] = ["Travel guide", "Text only"].map((displayName, index) => ({
  id: index ? "text" : "guide", displayName, provider: "Sample", contextWindowTokens: 8192,
  modalities: index ? ["text"] : ["text", "image", "file"],
  tier: index ? { latency: "fast", cost: "low" } : { latency: "standard", cost: "medium" },
  defaultParameters: { temperature: 0.7, maxOutputTokens: 1024, topP: 1, ...(index ? {} : { reasoningEffort: "medium" }) },
  capabilities: { reasoning: !index, toolCalling: false, a2uiCatalogIds: [], structuredOutputs: false },
}));

const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ messages, signal, forwardedProps }) {
    const model = forwardedProps?.modelId;
    if (typeof model === "string" && !models.some(item => item.id === model)) {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify({ model, messages: messages.map(({ role, content }) => ({ role, content })),
          temperature: forwardedProps?.temperature, top_p: forwardedProps?.topP, max_tokens: forwardedProps?.maxOutputTokens,
          reasoning_effort: forwardedProps?.reasoningEffort }),
      });
      if (!response.ok) throw new Error("LM Studio could not complete this reply.");
      yield { type: "text-delta", partId: "reply", delta: await response.text() };
      yield { type: "run-finished" };
      return;
    }
    const attached = Array.isArray(messages.at(-1)?.content);
    if (forwardedProps?.modelId !== "text") {
      yield { type: "reasoning-delta", delta: "Comparing the sample journey times and transfer options." };
    }
    const lines = [attached ? "Attachment received. " : "", "The **Coastal Express** departs at **09:15**. ",
      "Take the direct train from platform 6. ", "For a quieter trip, try carriage 4."];
    for (const delta of lines) {
      if (!delta) continue;
      await new Promise(resolve => setTimeout(resolve, 450));
      if (signal?.aborted) return;
      yield { type: "text-delta", partId: "reply", delta };
    }
    yield { type: "run-finished" };
  },
};

function demoStore(long: boolean) {
  const store = createOmniChatStore({ instanceId: "rail", models });
  store.dispatch({ type: "session/upsert", session: { id: "trip", title: "Morning departures", pinned: false,
    archived: false, tags: [], createdAtMs: 1, updatedAtMs: 1, modelId: "guide", modelParameters: models[0].defaultParameters ?? {} } });
  const text = (value: string) => ({ type: "text" as const, id: "content", text: value, isStreaming: false });
  for (let i = 1; i <= (long ? 500 : 2); i++) {
    const user = i % 2 === 1;
    const prompt = "What’s the fastest train to the coast tomorrow?";
    const answer = "The **08:40 Seaside Limited** is the fastest option. It reaches the coast at **10:05** with no changes.";
    store.dispatch({ type: "message/append", message: {
      id: String(i), sessionId: "trip", createdAtMs: i, parentId: i === 1 ? null : String(i - 1),
      role: user ? "user" : "assistant",
      parts: long ? [text("Message " + i + " · " + (user ? prompt : answer))] : user ? [text(prompt)] : [
        { type: "reasoning", id: "r", text: "Compared three sample departures and selected the shortest direct route.",
          status: "complete", durationMs: 4200, startedAtMs: 1 }, text(answer),
      ],
    } });
  }
  if (!long) {
    store.dispatch({ type: "message/regenerate", messageId: "2", draft: { id: "alternate", createdAtMs: 3,
      parts: [text("Try the **09:15 Coastal Express** for a later departure. The journey takes 1 hour 40 minutes.")] } });
    store.dispatch({ type: "branch/switch", messageId: "2" });
  }
  return store;
}

const Action: OmniChatSlotComponents["SendButton"] = props =>
  <Button asChild><BaseButton {...props} /></Button>;

const selector: ModelSelectorProps = {
  extraProperties: model => [
    ...(model.id === "text" ? [] : [{
      key: "reasoningEffort", label: "Thinking level", showInTrigger: true,
      options: [{ label: "Low", value: "low" }, { label: "Medium", value: "medium" }, { label: "High", value: "high" }],
    }]),
    { key: "maxOutputTokens", label: "Response length", options: [
      { label: "Short", value: 256 }, { label: "Standard", value: 1024 }, { label: "Long", value: 2048 },
    ] },
  ],
};

const chatSlots = {
  ChatHeader: ({ className }) => <div className={className}><TrainFront size={19} aria-hidden />Morning departures</div>,
  MessageAvatar: ({ message, className }) => {
    const Icon = message.role === "user" ? UserRound : TrainFront;
    return <span className={className}><Icon size={14} aria-hidden /></span>;
  },
  SendButton: Action,
  StopButton: Action,
} satisfies Partial<OmniChatSlotComponents>;

function ModelTrigger() {
  return <><SlidersHorizontal size={16} aria-hidden />Model settings</>;
}

function Controls({ toggle, long, micLabel, toggleLabel }: {
  toggle: () => void; long: boolean; micLabel: boolean; toggleLabel: () => void;
}) {
  const { negotiating } = useModelSelection();
  const streaming = useChatStore(state => !!state.stream.activeMessageId);
  return <div className={styles.controls}>
    <button disabled={streaming || negotiating} aria-pressed={long} onClick={toggle}>
      {long ? "Short chat" : "500 messages"}
    </button>
    <BaseButton aria-pressed={micLabel} onClick={toggleLabel}>Mic label</BaseButton>
    <ModelSelector components={{ ModelTrigger }} />
  </div>;
}

function Demo({ long, toggle }: { long: boolean; toggle: () => void }) {
  const [store] = useState(() => demoStore(long));
  const [micLabel, setMicLabel] = useState(false);
  return <OmniChatProvider config={{ transport }} store={store}>
    <div className={styles.title}>
      <div><h1>Coastal rail guide</h1><p>Choose a sample profile or a local LM Studio model below.</p></div>
      <Controls long={long} toggle={toggle} micLabel={micLabel} toggleLabel={() => { setMicLabel(value => !value); }} />
    </div>
    <div className={styles.panel}>
      <ChatManager attachments voiceInput={VoiceInput} showVoiceLabel={micLabel} modelSelector={selector}
        acceptedFileTypes={["image/*", ".pdf", ".docx", ".xlsx", "text/plain"]}
        components={chatSlots}
        classNames={{ chatHeader: styles.heading, messageHeader: styles.author, messageAvatar: styles.avatar,
          sendButton: styles.send, stopButton: styles.stop }} />
    </div>
  </OmniChatProvider>;
}

export default function ChatPreview() {
  const [long, setLong] = useState(false);
  return <>
    <header><div className="bar">
      <span className="logo"><MessageSquareText size={22} aria-hidden /></span>
      <strong>Chat lab</strong>
      <Link href="/v2-preview" className={styles.link}>Provider lab</Link>
    </div></header>
    <main className={styles.main}>
      <Demo long={long} key={String(long)} toggle={() => { setLong(value => !value); }} />
    </main>
  </>;
}
