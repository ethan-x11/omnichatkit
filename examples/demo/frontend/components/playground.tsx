"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, useContext, useMemo, useEffect, useLayoutEffect, useRef, useCallback, createContext, type ComponentProps } from "react";
import { OmniChat, useToolAction, useOmniChat, useChatStore } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { Armchair, ArrowUpRight, Blocks, Brain, CloudSun, History, LayoutTemplate, SlidersHorizontal, RefreshCw, RotateCcw, Route, Trash2 } from "lucide-react";
import { gallery, isTitle, mediaPolicy, promptFor, prompts, simulate, starters } from "@/lib/simulation";
import { signal } from "@/lib/companion";
import { analytics } from "./analytics";
import { ProtocolLink } from "./protocol-link";
import { SeparateParts } from "./separate-parts";
import { BrandMark, repo, useAccent, useTheme } from "./shell";
import { accentSeed } from "@/lib/palette";
import { useBackend } from "@/lib/backend";
import { respond, patience } from "@/lib/direct-agent";
import { createStorage } from "@/lib/sessions";
import { label, type Provider } from "@/lib/inference";
import { Connect } from "./connect";
import { Button } from "./ui/button";

const delivered = new WeakSet<{ text: string }>();
const Prompt = createContext<{ text: string } | null>(null);
const Thinking = createContext<{ on: boolean; toggle: () => void }>({ on: false, toggle: () => undefined });
function PromptInput(props: ComponentProps<"textarea">) {
  const input = useRef<HTMLTextAreaElement>(null);
  const prompt = useContext(Prompt);
  const thinking = useContext(Thinking);
  useEffect(() => {
    const field = input.current;
    if (!field || !prompt || delivered.has(prompt)) return;
    // Use the composer's own input and submit handlers so sessions and branches stay intact.
    const timer = setTimeout(() => {
      delivered.add(prompt);
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      set?.call(field, prompt.text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      requestAnimationFrame(() => field.form?.requestSubmit());
    }, 60);
    return () => clearTimeout(timer);
  }, [prompt]);
  return <><textarea {...props} ref={input} />
    <button type="button" className="think" aria-label="Think" aria-pressed={thinking.on} onClick={thinking.toggle}
      title={thinking.on ? "Thinking is on. Replies take longer." : "Let the model think before it answers"}><Brain size={16} aria-hidden /><span>Think</span></button></>;
}
const Inspect = createContext<(value: string) => void>(() => undefined);
const Attach = createContext<ReturnType<typeof createStorage>["attach"]>(() => () => undefined);
const Answering = createContext<(on: boolean) => void>(() => undefined);
function Booking() {
  const inspect = useContext(Inspect);
  const attach = useContext(Attach);
  const { processor, store } = useOmniChat();
  // A layout effect, so that the next version of the chat knows which one was open when it starts.
  useLayoutEffect(() => attach(store), [attach, store]);
  const report = useContext(Answering);
  const answering = useChatStore(state => !!state.stream.activeMessageId);
  useEffect(() => { report(answering); return () => report(false) }, [report, answering]);
  const surfaceId = useChatStore(state => {
    const ids = state.threadIndex[state.activeSessionId ?? ""] ?? [];
    for (let i = ids.length - 1; i >= 0; i--) {
      const part = state.messagesById[ids[i]]?.parts.findLast(p => p.type === "a2ui-surface");
      if (part?.type === "a2ui-surface") return part.surfaceId;
    }
    return "";
  });
  useEffect(() => {
    const model = processor.getSurface(surfaceId)?.model;
    if (!model) { inspect(""); return }
    const update = () => inspect(JSON.stringify(model.getSnapshot(), (key, value) =>
      /pass|secret|token|api.?key|email|phone|cardnumber/i.test(key) ? "[hidden]" : value, 2));
    update();
    return model.subscribe("/", update);
  }, [processor, surfaceId, inspect]);
  useToolAction({
    name: "reserveSeats", description: "Simulate a reservation for one to four people", requiresApproval: true,
    parameters: { type: "object", properties: { seats: { type: "integer", minimum: 1, maximum: 4 } }, required: ["seats"], additionalProperties: false },
    execute: ({ seats }) => ({ status: "reserved", seats: seats ?? 0 })
  });
  return null;
}
const slots = { ChatHeader: Booking, ComposerInput: PromptInput };
const welcome = { title: "What would you like to try?", description: "Pick a prompt or write your own message." };
const catalogs = [analytics];
const versions = ["OmniChat", "Separate parts"];
type Props = ComponentProps<typeof OmniChat>;
// Titles for the tools of the Python agents and of the simulation. Other tools get a readable name by themselves.
type Tools = NonNullable<NonNullable<Props["toolCallConfig"]>["tools"]>;
const forecast: Tools[string] = {
  title: ({ args: { loc, city = loc } }) => city ? `Weather in ${String(city)}` : "Weather",
  icon: <CloudSun size={16} />,
};
const toolCalls: Props["toolCallConfig"] = {
  tools: {
    agent_router: { title: "Choose agents", icon: <Route size={16} /> },
    get_weather_data: forecast,
    get_weather: forecast,
    render_dynamic_ui: { title: "Draw the interface", icon: <LayoutTemplate size={16} /> },
    example_search: { title: "Search examples" },
    catalog_search: { title: "Look up components", icon: <Blocks size={16} /> },
    get_a2ui_history: { title: "Read earlier interfaces", icon: <History size={16} /> },
    reserveSeats: {
      title: ({ args: { seats } }) => seats ? `Reserve ${String(seats)} ${seats === 1 ? "seat" : "seats"}` : "Reserve seats",
      icon: <Armchair size={16} />,
    },
  },
};
function Select({ title, value, options, change }: { title: string; value: string; options: string[]; change: (v: string) => void }) {
  return <label>{title}<select value={value} onChange={e => change(e.target.value)}>{options.map(x => <option key={x}>{x}</option>)}</select></label>
}
export function Playground() {
  const initial = useSearchParams().get("example");
  const mode = useTheme();
  const [chosen, choose] = useState<Provider | null>(null);
  const [failure, setFailure] = useState("");
  const [thinking, setThinking] = useState(false);
  // Read when a message is sent, so a switch never replaces the transport under a running reply.
  const wanted = useRef(false);
  const mind = useMemo(() => ({ on: thinking, toggle() { wanted.current = !wanted.current; setThinking(wanted.current) } }), [thinking]);
  const [lab, toggle] = useState(false);
  const [generation, reset] = useState(0);
  const [prompt, send] = useState<{ text: string } | null>(() => initial === "analytics" ? { text: prompts[3][1] } : initial && gallery.some(e => e.slug === initial) ? { text: promptFor(initial) } : null);
  const [version, build] = useState(versions[0]);
  const separate = version !== versions[0];
  const [answering, answer] = useState(false);
  const [display, layout] = useState("embedded");
  const [canvas, view] = useState("inline");
  const [theme, setTheme] = useState("site");
  const [motion, preset] = useState("fluid");
  const siteAccent = useAccent();
  const [customHue, setCustomHue] = useState<number>();
  const accent = customHue ?? siteAccent.hue;
  const [model, readModel] = useState("");
  const [events, record] = useState<string[]>([]);
  const [surface, inspect] = useState<unknown[]>([]);
  const [busy, setBusy] = useState(false);
  const broken = useRef(false);
  useEffect(() => {
    if (!busy) return;
    signal("busy");
    return () => signal(broken.current ? "failed" : "done");
  }, [busy]);
  // A running backend replaces a direct connection. Forget its key too.
  const { backend, recheck } = useBackend(busy, useCallback(() => choose(null), []));
  const direct = backend.online ? null : chosen;
  const live = backend.online && !!backend.model;
  const [chats, renew] = useState(createStorage);
  const storage = useMemo(() => chats.adapter(live), [chats, live]);
  const change = useCallback((next: Provider | null) => { choose(next); setFailure("") }, []);
  const transport = useMemo(() => {
    const adapter = createAGUIAdapter({
      url: "/api/agent/orchestrator", envelopeUrl: "/api/a2ui/action", timeoutMs: patience + 5000,
      fetch: async (url, init) => {
        const signal = init.signal as AbortSignal;
        const data = JSON.parse(init.body), action = data.envelope?.action;
        if (action) {
          // The backend's agent answers for interfaces it made, so it needs what the action carries.
          // Everything else is simulated, and what people entered stays in the page.
          const known = live && action.surfaceId.startsWith("ui-");
          if (!known) { action.context = {}; delete action.userMessage }
          // It also needs to know the chat, because a copied chat has interfaces with the same IDs.
          data.metadata = known ? { threadId: data.metadata?.threadId } : {};
        }
        const response = direct ? respond(init.body, direct, signal) : live ? await fetch(url, { ...init, signal, body: JSON.stringify(data) }) : simulate(init.body, signal);
        if (!response.ok && url.includes("orchestrator")) throw new Error("Model unavailable");
        if (!response.body || !url.includes("orchestrator") || isTitle(data)) return response;
        // Observe event names only. Forward the original bytes without buffering the reply.
        const decoder = new TextDecoder();
        let pending = "";
        const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(bytes, controller) {
            const lines = (pending + decoder.decode(bytes, { stream: true })).split("\n");
            pending = lines.pop() ?? "";
            const names = lines.flatMap(line => {
              const match = /^data:.*?"type"\s*:\s*"([A-Z_]+)"/.exec(line);
              return match ? [match[1]] : [];
            });
            if (names.length) record(old => [...names.reverse(), ...old].slice(0, 60));
            controller.enqueue(bytes);
          }
        }));
        return new Response(stream, { headers: response.headers });
      }
    });
    return {
      ...adapter, async *send(req: Parameters<typeof adapter.send>[0]) {
        // A title arrives in the background. If it fails, the chat keeps its first message as the title.
        if (isTitle(req)) { yield* adapter.send(req); return }
        broken.current = false; setBusy(true); setFailure("");
        const fail = (message = "The last reply was interrupted. Try again.") => { broken.current = true; setFailure(message) };
        try {
          for await (const event of adapter.send({ ...req, forwardedProps: { ...req.forwardedProps, thinking: wanted.current } })) {
            if (event.type === "a2ui") inspect(old => [event.payload, ...old].slice(0, 12));
            if (event.type === "error" && (direct || live)) {
              const { payload } = event;
              fail(payload && typeof payload === "object" && "message" in payload ? String(payload.message) : undefined);
            }
            yield event;
          }
        } catch (error) {
          if (!req.signal?.aborted && (direct || live)) fail();
          throw error;
        } finally { setBusy(false) }
      }
    };
  }, [direct, live]);
  const config = {
    transport, sessionStorage: storage, generateTitle: true, a2uiCatalogs: catalogs, urlPolicy: mediaPolicy, motionPreset: motion as Props["motionPreset"],
  };
  const look = { mode: (theme === "site" ? mode : theme) as "dark" | "light" | "high-contrast", seed: accentSeed(accent) };
  const content = {
    components: slots, toolCallConfig: toolCalls, welcome, suggestions: starters, assistantName: "Omni",
    disclaimer: "AI can make mistakes. Bookings here are simulated.",
  };
  return <div className="work playground">
    <div className="workhead"><div><span className="eyebrow">Interactive demo</span><h1>Playground</h1></div>
      <div className="flexrow">{backend.checked && !backend.online && <Connect provider={chosen} change={change} />}
        <Button variant="outline" aria-expanded={lab} onClick={() => toggle(!lab)}><SlidersHorizontal />Layout Settings</Button>
        <button title={live ? "Start over. Saved chats stay under Sessions." : "Clear conversations"} aria-label={live ? "Start over" : "Clear conversations"} className="icon"
          onClick={() => { send(null); reset(n => n + 1); renew(createStorage); record([]); inspect([]) }}>{live ? <RotateCcw /> : <Trash2 />}</button></div>
    </div>
    <div className="notice" role="status">{!backend.checked ? <span>Checking connection…</span> : <>
      {backend.online ? <><strong><i className="online" /> Backend online</strong>
        {backend.model ? <span>{backend.model}{backend.provider && " · " + backend.provider}{!failure && !backend.ready && ". The model server didn’t list this model. Check backend/.env if replies fail."}{failure && ". " + failure}</span>
          : <span>No model is set, so replies are simulated. Add <code>INFERENCE_MODEL</code> to <code>backend/.env</code> and restart the backend.</span>}</>
        : direct ? <><strong><i className="online" /> Live</strong><span>{failure || direct.model + " · " + label(direct)}</span></>
          : !backend.local && <><strong>Mock mode</strong><span>Connect a model, or fork the repo and configure backend to test it in action</span></>}
      {backend.local && !backend.online && <><strong className="off"><i className="offline" /> Backend offline</strong>
        {!direct && <span>{backend.problem || "Replies are simulated until it starts."} {backend.url && <>Checking <code>{backend.url}</code></>}</span>}</>}
      {!backend.local && !direct && <a href={repo + "/fork"}>Fork repository <ArrowUpRight size={13} /></a>}
      {!direct && !(live && backend.ready) && <Link href="/docs/demo-setup">Setup guide</Link>}
      {backend.local && <button onClick={recheck}><RefreshCw size={13} />Check again</button>}</>}</div>
    <div className="scenarios">
      {/* A reply is saved once it is complete, also after an approval. Switching earlier would lose it. */}
      <div className="versions" role="radiogroup" aria-label="Chat version" title={answering ? "Wait for the reply, or answer the approval, to switch" : undefined}>
        {versions.map(name => <label key={name}><input type="radio" name="version" checked={name === version} disabled={answering}
          onChange={() => { send(null); build(name) }} />{name}</label>)}</div>
      {prompts.map(([label, text]) => <button key={label} disabled={busy} onClick={() => send({ text })}>{label}</button>)}
      <select aria-label="Basic Catalog examples" value="" disabled={busy} onChange={e => send({ text: promptFor(e.target.value) })}>
        <option value="" disabled>All {gallery.length} examples</option>{gallery.map(e => <option value={e.slug} key={e.slug}>{e.name}</option>)}
      </select></div>
    <div className="lab">
      <section className="chat pane">
        <Attach value={chats.attach}><Inspect value={readModel}><Thinking value={mind}><Prompt value={prompt}><Answering value={answer}>
          {separate ? <SeparateParts key={generation} config={{ ...config, theme: look.mode, seed: look.seed }} surfaceTitle={chats.surfaceTitle} {...content} />
            : <OmniChat key={generation} {...config} {...content} title="OmniChatKit" subtitle="Replies with text, forms and charts" icon={<BrandMark />}
              display={display as Props["display"]} sessionVariant="inline-sheet" a2uiSurfaceTitle={chats.surfaceTitle} a2uiCanvasMode={canvas as Props["a2uiCanvasMode"]}
              theme={look} defaultOpen host={<div className="empty">Application workspace</div>} />}
        </Answering></Prompt></Thinking></Inspect></Attach>
      </section>
      {lab && <aside className="pane inspector"><h2>Layout Settings</h2>
        {separate ? <p>The page places separate parts itself, so Layout and Surface only apply to OmniChat.</p> : <>
          <Select title="Layout" value={display} change={v => { send(null); layout(v) }} options={["embedded", "floating", "sheet", "drawer", "inline-sheet", "inline-drawer"]} />
          <Select title="Surface" value={canvas} change={view} options={["inline", "docked", "tabs", "modal"]} /></>}
        <Select title="Theme" value={theme} change={setTheme} options={["site", "dark", "light", "high-contrast"]} />
        <Select title="Motion" value={motion} change={preset} options={["fluid", "snappy", "minimal", "none"]} />
        <label>Accent<input type="range" value={accent} min="0" max="359" onChange={e => setCustomHue(Number(e.target.value))} /></label>
        <p>Use Edit or Regenerate on a message to branch. Try Approval to review a tool call. Interfaces arrive as <ProtocolLink to="A2UI" /> messages, and replies stream over <ProtocolLink to="AG-UI" />.</p>
        <details open><summary>Surface data</summary><pre>{model || "No active surface"}</pre></details>
        <details open><summary>A2UI messages</summary><pre>{surface.length ? JSON.stringify(surface, null, 2) : "Waiting for a surface"}</pre></details>
        <details open><summary>AG-UI stream events</summary><pre>{events.join("\n") || "Waiting for a prompt"}</pre></details>
      </aside>}
    </div>
  </div>;
}
