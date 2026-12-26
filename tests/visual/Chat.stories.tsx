import {
  A2UICanvas, ChatManager, OmniChat, OmniChatProvider, SessionControls, SessionManager, useA2UISurfaces, useOmniChat,
  type A2UICanvasProps, type ChatDisplayMode, type OmniChatProps, type SessionManagerProps, type TransportAdapter,
} from "../../src";
import type { MotionPreset } from "../../src/motion";
import { Avatar, AvatarFallback, Button, type Theme } from "../../src/ui";
import "../../src/styles/tokens.css";
import "../../src/styles/styles.css";
import "./chat.css";

const answer = [
  "The **08:40 Coastal Express** runs direct from platform 6.",
  "| Train | Departs | Fare |\n| --- | --- | --- |\n| Express | 08:40 | £24 |\n| Local | 09:15 | £18 |",
].join("\n\n");

const ticket = (surfaceId: string) => ({ version: "1.0" as const, createSurface: { surfaceId, components: [
  { id: "root", component: "Card", child: "body" },
  { id: "body", component: "Column", children: ["title", "note", "save"] },
  { id: "title", component: "Text", text: "### Central to Bay Point" },
  { id: "note", component: "Text", variant: "caption", text: "Direct, 1 h 25 min" },
  { id: "save", component: "Button", child: "save_label", variant: "primary", action: { event: { name: "save" } } },
  { id: "save_label", component: "Text", text: "Save trip" },
] } });

/** Every prompt gets the same reply, so a snapshot only depends on the props. */
const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ runId }) {
    yield { type: "reasoning-delta", delta: "Comparing the morning trains." };
    yield { type: "tool-call", payload: {
      type: "input-available", toolCallId: runId, toolName: "searchTrains", input: { to: "Bay Point" } } };
    yield { type: "tool-call", payload: { type: "output-available", toolCallId: runId, output: [{ train: "Express", fare: 24 }] } };
    yield { type: "text-delta", partId: "answer", delta: answer };
    yield { type: "a2ui", payload: ticket(runId) };
    yield await Promise.resolve({ type: "run-finished" as const });
  },
};

interface ChatArgs { display: ChatDisplayMode; theme: Theme; motionPreset: MotionPreset; a2uiCanvasMode: "inline" | "docked" }

function Trip() {
  return <div className="trip">
    <h1>Bay Point</h1>
    <p>Harbour walks, sea bathing and the Saturday market.</p>
  </div>;
}

function Chat({ display, brand, ...props }: ChatArgs & { brand?: Partial<OmniChatProps> }) {
  return <main className="visual-chat" data-display={display}>
    {display === "embedded" && <Trip />}
    <OmniChat key={display} display={display} {...props} title="Rail assistant" transport={transport}
      sessionStorage={{ mode: "memory" }} toolCallConfig={{ defaults: { defaultExpanded: false } }} host={<Trip />} {...brand} />
  </main>;
}

export default {
  title: "Chat/OmniChat",
  parameters: { layout: "fullscreen" },
  args: { display: "embedded", theme: "light", motionPreset: "fluid", a2uiCanvasMode: "inline" } satisfies ChatArgs,
  argTypes: {
    display: { control: "select", options: ["embedded", "floating", "drawer", "sheet", "inline-drawer", "inline-sheet"] },
    theme: { control: "select", options: ["light", "dark", "high-contrast"] },
    motionPreset: { control: "select", options: ["fluid", "snappy", "minimal", "none"] },
    a2uiCanvasMode: { control: "select", options: ["inline", "docked"] },
  },
};

export const Layouts = { render: (args: ChatArgs) => <Chat {...args} /> };

/** Far larger than any place that shows it. The gradient also needs its own definition to stay visible. */
const logo = <svg width="640" height="640" viewBox="0 0 64 64" fill="none">
  <defs><linearGradient id="rail" x2="1" y2="1"><stop stopColor="#2f6bff" /><stop offset="1" stopColor="#12b5a5" /></linearGradient></defs>
  <rect width="64" height="64" rx="16" fill="url(#rail)" />
  <path d="M20 44 32 18l12 26M25 34h14" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
</svg>;

const face = (initials: string) => <Avatar><AvatarFallback>{initials}</AvatarFallback></Avatar>;

const brand: Partial<OmniChatProps> = {
  subtitle: "Usually replies in seconds",
  icon: logo,
  headerActions: <Button variant="borderless">Help</Button>,
  welcome: { title: "How can I help you?", description: "Ask about trains, seats or fares." },
  suggestions: ["Trains to Bay Point", { label: "Book a seat", prompt: "Reserve two seats for tomorrow" }, "Compare fares for the weekend"],
  placeholder: "Ask about trains…",
  disclaimer: "AI can make mistakes. Check important info.",
  assistantName: "Rail assistant",
  userName: "Sam",
  assistantAvatar: face("RA"),
  userAvatar: face("S"),
};

export const Branded = { render: (args: ChatArgs) => <Chat {...args} brand={brand} /> };

export const LongBrand = { render: (args: ChatArgs) => <Chat {...args} brand={{ ...brand,
  title: "Rail assistant for coastal and mountain journeys", subtitle: "Usually replies in seconds, every day of the week" }} /> };

/** A host page that would clip the chat: it scrolls, and the chat sits in a transformed box with hidden overflow. */
export const Clipped = { render: (args: ChatArgs) => <main className="visual-page">
  <Trip />
  <div className="box"><OmniChat {...args} {...brand} title="Rail assistant" transport={transport} sessionStorage={{ mode: "memory" }} /></div>
  <Trip />
</main> };

function TripCanvas(props: Pick<A2UICanvasProps, "className" | "style" | "classNames">) {
  const { processor } = useOmniChat();
  const surfaces = useA2UISurfaces();
  return <A2UICanvas {...props} mode="tabs" processor={processor}
    surfaces={surfaces.map(({ surfaceId }, index) => ({ surfaceId, title: "Ticket " + String(index + 1) }))} />;
}

type PartsArgs = Pick<ChatArgs, "theme"> & { controls: boolean; variant: NonNullable<SessionManagerProps["variant"]> };

export const Parts = {
  args: { controls: true, variant: "inline-drawer" },
  render: ({ theme, controls, variant }: PartsArgs) => <main className="visual-parts">
    <OmniChatProvider config={{ transport, theme, sessionStorage: { mode: "memory" } }}>
      <header><h2>Trips</h2>{controls && <SessionControls />}</header>
      <div className="columns">
        <SessionManager variant={variant} />
        <section aria-label="Conversation"><ChatManager showSurfaces={false} toolCallConfig={{ defaults: { defaultExpanded: false } }} /></section>
        <aside aria-label="Tickets"><TripCanvas /></aside>
      </div>
    </OmniChatProvider>
  </main>,
};

type FillArgs = Pick<ChatArgs, "theme"> & { container: "block" | "row" | "column" | "grid" };

/** Only the container has a size. The chat has no styles of its own. */
export const Fill = {
  args: { container: "row" },
  render: ({ theme, container }: FillArgs) => <main className="visual-fill">
    <OmniChatProvider config={{ transport, theme, sessionStorage: { mode: "memory" } }}>
      <div className={container}>
        {container !== "block" && <p>Your content</p>}
        <ChatManager fill disclaimer="Check important details." />
      </div>
    </OmniChatProvider>
  </main>,
};

/** The page sets the size, border and colors of the chat, and of the window it opens in. */
export const Styled = {
  argTypes: { dockPosition: { control: "select", options: ["left", "right", "top", "bottom"] } },
  render: ({ display, ...args }: ChatArgs & Pick<OmniChatProps, "dockPosition">) => <main className="visual-styled">
    <OmniChat key={display} display={display} {...args} title="Rail assistant" transport={transport} showHeader host={<Trip />}
      className="host-chat" style={{ "--oc-bg": "#fffaf3" }} classNames={{ panel: "host-panel" }} />
    <aside>Your content</aside>
  </main>,
};

/** No element around the parts. Their own props arrange them. */
export const StyledParts = {
  args: { controls: false, variant: "inline-drawer" },
  render: ({ theme, controls, variant }: PartsArgs) => <OmniChatProvider className="visual-styled" style={{ height: "100dvh" }}
    config={{ transport, theme, sessionStorage: { mode: "memory" } }}>
    {controls && <SessionControls />}
    <SessionManager variant={variant} className="host-list" />
    <ChatManager fill className="host-card" style={{ flex: 2 }} showSurfaces={false} />
    <TripCanvas className="host-card" style={{ flex: 1 }} classNames={{ tabList: "host-tabs", tabPanel: "host-ticket" }} />
  </OmniChatProvider>,
};
