"use client";

import Link from "next/link";
import { Button as BaseButton } from "@base-ui/react/button";
import { MessageSquareText, SlidersHorizontal, TrainFront, UserRound } from "lucide-react";
import { useState } from "react";
import { ChatManager, ModelSelector, OmniChat, OmniChatProvider, useChatStore, useModelSelection, useSessions, type ModelSelectorProps, type OmniChatSlotComponents } from "omnichatkit";
import { Button, VoiceInput } from "omnichatkit/ui";
import { createOmniChatStore, type ModelDefinition, type TransportAdapter } from "omnichatkit/core";
import "omnichatkit/styles.css";
import { createRailDemo, railTools } from "./activity";
import { studioEvents } from "./studio-events";
import activity from "./activity.module.css";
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
  async *send({ messages, signal, forwardedProps, streaming = true }) {
    const model = forwardedProps?.modelId;
    if (typeof model === "string" && !models.some(item => item.id === model)) {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal,
        body: JSON.stringify({ model, stream: streaming, messages: messages.map(({ role, content }) => ({ role, content })),
          temperature: forwardedProps?.temperature, top_p: forwardedProps?.topP, max_tokens: forwardedProps?.maxOutputTokens,
          reasoning_effort: forwardedProps?.reasoningEffort }),
      });
      if (!response.ok || !response.body) throw new Error("LM Studio could not complete this reply.");
      yield* studioEvents(response.body, streaming);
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
    ...(!model.capabilities.reasoning ? [] : [{
      key: "reasoningEffort", label: model.capabilities.reasoningOptions?.includes("on") ? "Thinking" : "Thinking level",
      showInTrigger: true,
      options: (model.capabilities.reasoningOptions ?? ["low", "medium", "high"]).map(value => ({
        label: value.charAt(0).toUpperCase() + value.slice(1), value,
      })),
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
  EditButton: BaseButton,
  CopyButton: BaseButton,
} satisfies Partial<OmniChatSlotComponents>;

function ModelTrigger() {
  return <><SlidersHorizontal size={16} aria-hidden />Model settings</>;
}

function Controls({ toggle, long, micLabel, toggleLabel, children }: {
  toggle: () => void; long: boolean; micLabel: boolean; toggleLabel: () => void; children: React.ReactNode;
}) {
  const { negotiating } = useModelSelection();
  const streaming = useChatStore(state => !!state.stream.activeMessageId);
  return <div className={styles.controls}>
    <button disabled={streaming || negotiating} aria-pressed={long} onClick={toggle}>
      {long ? "Short chat" : "500 messages"}
    </button>
    <BaseButton aria-pressed={micLabel} onClick={toggleLabel}>Mic label</BaseButton>
    {children}
    <ModelSelector components={{ ModelTrigger }} />
  </div>;
}

type ChatSettings = {
  streaming: boolean;
  showJumpLabel: boolean;
  showReasoningAfterGeneration: boolean;
  children: React.ReactNode;
};

function Demo({ long, toggle, children, ...settings }: ChatSettings & { long: boolean; toggle: () => void }) {
  const [store] = useState(() => demoStore(long));
  const [micLabel, setMicLabel] = useState(false);
  return <OmniChatProvider config={{ transport }} store={store}>
    <div className={styles.title}>
      <div><h1>Coastal rail guide</h1><p>Choose a sample profile or a local LM Studio model below.</p></div>
      <Controls long={long} toggle={toggle} micLabel={micLabel} toggleLabel={() => { setMicLabel(value => !value); }}>
        {children}
      </Controls>
    </div>
    <div className={styles.panel}>
      <ChatManager {...settings} attachments voiceInput={VoiceInput} showVoiceLabel={micLabel} modelSelector={selector}
        acceptedFileTypes={["image/*", ".pdf", ".docx", ".xlsx", "text/plain"]}
        components={chatSlots}
        classNames={{ chatHeader: styles.heading, messageHeader: styles.author, messageAvatar: styles.avatar,
          sendButton: styles.send, stopButton: styles.stop }} />
    </div>
  </OmniChatProvider>;
}

const standaloneSlots = {
  ...chatSlots,
  ChatHeader: ({ className }) => {
    const { activeSession } = useSessions();
    return <div className={className}><TrainFront size={19} aria-hidden /><span>{activeSession?.title ?? "Rail assistant"}</span></div>;
  },
  EmptyState: () => <div className={styles.welcome}>
    <TrainFront size={28} aria-hidden />
    <h2>Where are you headed?</h2>
    <p>Ask about departures, journey times or platforms.</p>
  </div>,
} satisfies Partial<OmniChatSlotComponents>;

function Standalone({ children, ...settings }: ChatSettings) {
  const [demo] = useState(() => createRailDemo(transport));
  const [showTools, setShowTools] = useState(true);
  const [customTools, setCustomTools] = useState(true);
  const [dark, setDark] = useState(false);
  const [editLabel, setEditLabel] = useState(false);
  return <>
    <div className={styles.title}>
      <div><h1>Coastal rail guide</h1><p>The sample guide simulates three rail lookups per reply.</p></div>
      <div className={styles.controls}>
        <BaseButton aria-pressed={showTools} onClick={() => setShowTools(value => !value)}>Tool calls</BaseButton>
        <BaseButton aria-pressed={customTools} disabled={!showTools}
          onClick={() => setCustomTools(value => !value)}>Host style</BaseButton>
        <BaseButton aria-pressed={editLabel} onClick={() => setEditLabel(value => !value)}>Edit label</BaseButton>
        {children}
        <BaseButton aria-pressed={dark} onClick={() => setDark(value => !value)}>Dark theme</BaseButton>
      </div>
    </div>
    <div className={styles.panel + " " + styles.standalone}>
      <OmniChat {...settings} transport={demo.transport} models={models} defaultModelId="guide" modelSelector={selector}
        showToolCalls={showTools} toolCallConfig={customTools ? railTools : undefined}
        showEditLabel={editLabel}
        sessionStorage={{ mode: "memory" }} theme={{ mode: dark ? "dark" : "light" }}
        components={customTools ? { ...standaloneSlots, ToolActivity: demo.ToolActivity } : standaloneSlots}
        classNames={{ toolActivity: customTools ? activity.activity : "", chatHeader: styles.heading, messageHeader: styles.author,
          messageAvatar: styles.avatar, sendButton: styles.send, stopButton: styles.stop }} />
    </div>
  </>;
}

export default function ChatPreview() {
  const [long, setLong] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [streaming, setStreaming] = useState(true);
  const [showJumpLabel, setShowJumpLabel] = useState(false);
  const [showReasoningAfterGeneration, setShowReasoning] = useState(true);
  const settings = { streaming, showJumpLabel, showReasoningAfterGeneration };
  const controls = <>
    <BaseButton aria-pressed={streaming} onClick={() => setStreaming(value => !value)}>Streaming</BaseButton>
    <BaseButton aria-pressed={showReasoningAfterGeneration} onClick={() => setShowReasoning(value => !value)}>
      Show past thoughts
    </BaseButton>
    <BaseButton aria-pressed={showJumpLabel} onClick={() => setShowJumpLabel(value => !value)}>Jump label</BaseButton>
  </>;
  return <>
    <header><div className="bar">
      <span className="logo"><MessageSquareText size={22} aria-hidden /></span>
      <strong>Chat lab</strong>
      <BaseButton className={styles.toggle} aria-pressed={standalone} onClick={() => setStandalone(value => !value)}>
        Standalone
      </BaseButton>
      <Link href="/v2-preview" className={styles.link}>Provider lab</Link>
    </div></header>
    <main className={standalone ? styles.main + " " + styles.full : styles.main}>
      {standalone ? <Standalone {...settings}>{controls}</Standalone> :
        <Demo {...settings} long={long} key={String(long)} toggle={() => { setLong(value => !value); }}>{controls}</Demo>}
    </main>
  </>;
}
