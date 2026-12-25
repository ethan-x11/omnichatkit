import { OmniChat, type ChatDisplayMode, type TransportAdapter } from "../../src";
import type { MotionPreset } from "../../src/motion";
import type { Theme } from "../../src/ui";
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

function Chat({ display, ...props }: ChatArgs) {
  return <main className="visual-chat" data-display={display}>
    {display === "embedded" && <Trip />}
    <OmniChat key={display} display={display} {...props} title="Rail assistant" transport={transport}
      sessionStorage={{ mode: "memory" }} toolCallConfig={{ defaults: { defaultExpanded: false } }} host={<Trip />} />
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
