import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  A2UICanvas, OmniChat, useToolAction, type ChatDisplayMode, type ModelDefinition, type TransportAdapter,
} from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry, basicCatalogId } from "../../../src/a2ui";
import { basicCatalog } from "../../../src/a2ui/catalog-basic";
import { createMemorySessionAdapter } from "../../../src/core";
import { OmniMotionProvider, type MotionPreset } from "../../../src/motion";
import {
  Alert, Avatar, AvatarFallback, Badge, Button, Card, Checkbox, Collapsible, Command, Dialog, Drawer, DropdownMenu, Input,
  MarkdownView, Popover, ScrollArea, Select, Separator, Sheet, Skeleton, Slider, Switch, Tabs, Textarea, ThemeScope, Toast,
  Tooltip, VoiceInput, type Theme,
} from "../../../src/ui";
import "../../../src/styles/tokens.css";
import "../../../src/styles/styles.css";

const params = new URLSearchParams(location.search);
const theme = (params.get("theme") ?? "light") as Theme;
const motionPreset = (params.get("motion") ?? "fluid") as MotionPreset;

const surface = (surfaceId: string) => ({ version: "1.0" as const, createSurface: { surfaceId, components: [
  { id: "root", component: "Button", child: "label", variant: "primary", action: { event: { name: "platform" } } },
  { id: "label", component: "Text", text: "Show platform" },
] } });

const answer = [
  "## Coastal route", "Change at **Harbour** and see the [timetable](https://example.org).",
  "| Train | Departs |\n| --- | --- |\n| Express | 08:40 |", "- [x] Book tickets\n- [ ] Pack", "```\nplatform 6\n```",
].join("\n\n");

// Prompts select a state. Tests release each streamed step so that every frame can be inspected.
const steps: (() => void)[] = [];
Object.assign(window, { releaseStep: () => { const next = steps.shift(); next?.(); return !!next; } });
const step = () => new Promise<void>(resolve => { steps.push(resolve); });

const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ messages, runId, signal }) {
    const last = messages.at(-1);
    const prompt = last?.content;
    if (last?.role === "tool") {
      yield { type: "text-delta", partId: "result", delta: "Reserved 2 seats." };
    } else if (prompt === "Reserve twice") {
      for (const seats of [1, 3]) yield { type: "tool-call", payload: {
        type: "input-available", toolCallId: runId + String(seats), toolName: "reserveSeats", input: { seats } } };
    } else if (prompt === "Reserve" || prompt === "Reserve for a group") {
      const names = prompt === "Reserve" ? [] : Array.from({ length: 12 }, (_, i) => [`guest${String(i + 1)}`, `Guest ${String(i + 1)}`]);
      yield { type: "tool-call", payload: { type: "input-available", toolCallId: runId, toolName: "reserveSeats",
        input: { seats: 2, ...Object.fromEntries(names) as Record<string, string> } } };
    } else if (prompt === "Fail") {
      yield { type: "text-delta", partId: "partial", delta: "Checking the" };
      throw new Error("Timetable unavailable");
    } else if (prompt === "Compare") {
      for (const id of ["fares", "seats", "platforms", "delays", "weather", "hotels"]) {
        yield { type: "tool-call", payload: { type: "input-available", toolCallId: runId + id, toolName: id, input: {} } };
        yield { type: "tool-call", payload: { type: "output-available", toolCallId: runId + id, output: "Done" } };
      }
      yield { type: "text-delta", partId: "answer", delta: Array.from({ length: 60 }, (_, i) => `Option ${String(i + 1)} is direct.`).join("\n\n") };
      await step();
    } else {
      await step();
      yield { type: "reasoning-delta", delta: "Comparing the morning trains." };
      await step();
      if (signal?.aborted) return;
      yield { type: "text-delta", partId: "intro", delta: "Looking up trains." };
      for (const id of ["fares", "seats"]) yield { type: "tool-call", payload: {
        type: "input-available", toolCallId: runId + id, toolName: id, input: { from: "Central", stops: ["Harbour", "Bay Point"] } } };
      await step();
      yield { type: "tool-call", payload: { type: "output-available", toolCallId: runId + "fares", output: [{ train: "Express", fare: 24 }] } };
      yield { type: "tool-call", payload: { type: "output-error", toolCallId: runId + "seats", errorText: "Seat map unavailable" } };
      yield { type: "text-delta", partId: "answer", delta: answer };
      yield { type: "a2ui", payload: surface(runId) };
    }
  },
  sendProtocolEnvelope(message) {
    if (!("action" in message)) return Promise.resolve([]);
    return Promise.resolve([{ version: "1.0", updateComponents: { surfaceId: message.action.surfaceId as string,
      components: [{ id: "root", component: "Text", text: "Platform 6" }] } }]);
  },
};

const model = (id: string, displayName: string): ModelDefinition => ({
  id, displayName, provider: "Local", contextWindowTokens: 4096, modalities: ["text", "image"],
  tier: { latency: "fast", cost: "low" },
  capabilities: { reasoning: true, toolCalling: true, structuredOutputs: false, a2uiCatalogIds: [basicCatalogId] },
});

function Header() {
  useToolAction({
    name: "reserveSeats", description: "Reserve seats", requiresApproval: true,
    parameters: { type: "object", required: ["seats"], properties: { seats: { type: "integer", minimum: 1, maximum: 4 } } },
    execute: ({ seats }: { seats?: unknown }) => Number(seats),
  });
  return null;
}

const storage = createMemorySessionAdapter();
for (const [index, title] of ["Lakeside weekend", "Mountain trip", "Harbour visit"].entries()) {
  await storage.create({ title, createdAtMs: index, updatedAtMs: index, pinned: index === 0, archived: false,
    tags: index === 1 ? ["Family"] : [], modelId: null, modelParameters: {} }, title);
}

function Chat() {
  const canvasMode = params.get("canvas");
  const brand = params.has("brand") && {
    subtitle: "Usually replies in seconds", icon: <img src={pixel} alt="Logo" />, headerActions: <Button variant="borderless">Help</Button>,
    welcome: { title: "How can I help you?", description: "Ask about trains, seats or fares." },
    suggestions: ["Plan", { label: "Book a seat", prompt: "Reserve" }], placeholder: "Ask about trains…",
    disclaimer: <>AI can make mistakes. <a href="#terms">Terms</a></>, assistantName: "Rail assistant", userName: "Sam",
    assistantAvatar: <Avatar><AvatarFallback>RA</AvatarFallback></Avatar>, userAvatar: <Avatar><AvatarFallback>S</AvatarFallback></Avatar>,
  };
  return <OmniChat transport={transport} theme={theme} motionPreset={motionPreset} title="Rail assistant"
    display={(params.get("display") ?? "embedded") as ChatDisplayMode} host={<p>Journey details</p>}
    models={[model("fast", "Fast rail"), model("deep", "Deep rail")]} defaultModelId="fast"
    modelSelector={{ modelsEndpoint: "/models.json", extraProperties: [{ key: "reasoningEffort", label: "Thinking",
      options: [{ label: "Low", value: "low" }, { label: "High", value: "high" }] }] }}
    sessionStorage={storage} attachments voiceInput={VoiceInput} components={{ ChatHeader: Header }}
    {...(canvasMode && { a2uiCanvasMode: canvasMode as "docked" | "tabs" })} {...brand} />;
}

const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const label = (name: string) => ({ "@accessibility": { label: name } });
const check = (path: string, message: string) => ({ "@checks": [
  { condition: { "@call": "required", args: { value: { "@path": path } } }, message }] });
const options = ["Window", "Aisle"].map(name => ({ label: name, value: name }));

function Catalog() {
  const [processor] = useState(() => {
    const next = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog])});
    const created = next.process({ version: "1.0", createSurface: { surfaceId: "trip",
      dataModel: { name: "", notes: "Quiet coach", seats: 2, quiet: true, extras: ["Window"], date: "2027-01-02", stops: ["Central", "Harbour"] },
      components: [
        { id: "root", component: "Column", children: ["title", "media", "rule", "tabs", "form", "stops", "terms"] },
        { id: "title", component: "Text", text: "## Alpine Express" },
        { id: "media", component: "Row", children: ["photo", "icon", "video", "audio"] },
        { id: "photo", component: "Image", url: pixel, variant: "smallFeature", ...label("Mountain lake") },
        { id: "icon", component: "Icon", name: "call", ...label("Call the station") },
        { id: "video", component: "Video", url: "/crossing.webm", ...label("Crossing the viaduct"), "@weight": 1 },
        { id: "audio", component: "AudioPlayer", url: "/chime.wav", ...label("Departure chime"), "@weight": 1 },
        { id: "rule", component: "Divider" },
        { id: "tabs", component: "Tabs", ...label("Ticket"), tabs: [
          { title: "Overview", child: "overview" }, { title: "Seat plan", child: "plan" }] },
        { id: "overview", component: "Card", child: "nested" },
        { id: "nested", component: "Card", child: "caption" },
        { id: "caption", component: "Text", variant: "caption", text: "Departs at 08:40" },
        { id: "plan", component: "Text", text: "Coach 4" },
        { id: "form", component: "Column", children: ["name", "notes", "date", "extras", "meal", "seats", "quiet", "save", "later", "skip"] },
        { id: "name", component: "TextField", label: "Passenger", value: { "@path": "/name" }, ...check("/name", "Enter a passenger name") },
        { id: "notes", component: "TextField", label: "Notes", variant: "longText", value: { "@path": "/notes" } },
        { id: "date", component: "DateTimeInput", label: "Departure", enableDate: true, value: { "@path": "/date" } },
        { id: "extras", component: "ChoicePicker", label: "Seat", variant: "multipleSelection", displayStyle: "chips", filterable: true,
          options, value: { "@path": "/extras" } },
        { id: "meal", component: "ChoicePicker", label: "Side", options, value: { "@path": "/extras" } },
        { id: "seats", component: "Slider", label: "Seats", min: 1, max: 6, steps: 5, value: { "@path": "/seats" } },
        { id: "quiet", component: "CheckBox", label: "Quiet coach", value: { "@path": "/quiet" } },
        ...(["primary", "default", "borderless"] as const).flatMap((variant, index) => {
          const id = ["save", "later", "skip"][index] ?? "";
          return [{ id, component: "Button", child: id + "_label", variant, action: { event: { name: id } } },
            { id: id + "_label", component: "Text", text: id === "save" ? "Save seat" : id === "later" ? "Decide later" : "Skip" }];
        }),
        { id: "stops", component: "List", ...label("Stops"), children: { componentId: "stop", path: "/stops" } },
        { id: "stop", component: "Text", text: { "@path": "" } },
        { id: "terms", component: "Modal", trigger: "open", content: "fare", ...label("Fare terms") },
        { id: "open", component: "Button", child: "open_label", action: { event: { name: "terms" } } },
        { id: "open_label", component: "Text", text: "Fare terms" },
        { id: "fare", component: "Text", text: "Refundable until departure." },
      ] } });
    if (!created) throw new Error("Invalid catalog fixture");
    return next;
  });
  return <OmniMotionProvider preset={motionPreset}><ThemeScope theme={theme}>
    <A2UICanvas processor={processor} surfaceId="trip" title="Alpine Express" />
  </ThemeScope></OmniMotionProvider>;
}

const stations = ["Central", "Harbour", "Summit"].map(name => ({ label: name, value: name }));

function Primitives() {
  const [choice, setChoice] = useState("None");
  const panel = { title: "Journey", description: "Your trip", children: <><Button>Confirm</Button><Input aria-label="Passenger" /></> };
  return <ThemeScope theme={theme}>
    <Card>
      <h2>Trip</h2>
      <Avatar role="img" aria-label="Aiko Tanaka"><AvatarFallback>AT</AvatarFallback></Avatar>
      {(["neutral", "success", "warning", "destructive"] as const).map(variant => <Badge key={variant} variant={variant}>{variant}</Badge>)}
      <Separator />
      <Card><Skeleton style={{ height: 24 }} />{(["neutral", "success", "warning", "destructive"] as const).map(variant =>
        <Alert key={variant} variant={variant}>{variant} notice</Alert>)}</Card>
    </Card>
    <form aria-label="Preferences">
      <label>Name <Input placeholder="Full name" /></label>
      <label>Notes <Textarea placeholder="Optional" /></label>
      <label>Meal <Checkbox defaultChecked /></label>
      <label>Notify <Switch /></label>
      <label>Minutes <Slider min={5} max={60} step={5} defaultValue={15} /></label>
      <label>Seat <Select><option>Window</option></Select></label>
      <Button>Save</Button> <Button variant="outline">Preview</Button> <Button variant="borderless">Clear</Button>
    </form>
    <Tabs label="Travel" items={[{ title: "Stations", value: "stations", content: "Kyoto" }, { title: "Info", value: "info", content: "Train" }]} />
    <Collapsible trigger="Details" defaultOpen>09:00</Collapsible>
    <ScrollArea aria-label="Stops" style={{ height: 60 }}>{stations.map(s => <p key={s.value}>{s.label}</p>)}</ScrollArea>
    <Command label="Find station" items={stations} onSelect={setChoice} />
    <MarkdownView>{answer}</MarkdownView>
    <p>Selected: {choice}</p>
    <DropdownMenu trigger="Destination" items={stations} onSelect={setChoice} />
    <Dialog trigger="Dialog" {...panel} /> <Sheet trigger="Sheet" {...panel} /> <Drawer trigger="Drawer" {...panel} />
    <Popover trigger="Popover" {...panel} /> <Tooltip trigger="Tooltip">Platform directions</Tooltip>
    <Toast duration={0}>Trip updated</Toast>
  </ThemeScope>;
}

const app = document.getElementById("app");
if (!app) throw new Error("Missing fixture container");
const views = { chat: Chat, catalog: Catalog, primitives: Primitives };
const View = views[(params.get("view") ?? "chat") as keyof typeof views];
createRoot(app).render(<View />);
