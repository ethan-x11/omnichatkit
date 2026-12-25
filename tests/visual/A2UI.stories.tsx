import { useState } from "react";
import { A2UICanvas, OmniChatProvider, type OmniChatConfig } from "../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../src/a2ui";
import { basicCatalog } from "../../src/a2ui/catalog-basic";
import type { Theme } from "../../src/ui";
import "../../src/styles/tokens.css";
import "../../src/styles/styles.css";

const seats = ["Window", "Aisle", "Middle"].map(value => ({ label: value, value }));
const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const text = (id: string, value: string, variant = "body") => ({ id, component: "Text", text: value, variant });
const button = (id: string, label: string, variant = "default") => [
  { id, component: "Button", child: id + "_label", variant, action: { event: { name: id } } }, text(id + "_label", label),
];

const surfaces = {
  /** All 18 components, with every input variant and one failed check. */
  catalog: {
    dataModel: {
      name: "", notes: "Quiet coach", seats: 3, quiet: true, extras: ["Window", "Aisle"], seat: ["Aisle"],
      date: "2027-01-02", stops: ["Central", "Harbour", "Summit"],
    },
    components: [
      { id: "root", component: "Card", child: "body" },
      { id: "body", component: "Column", children: [
        "photo", "title", "subtitle", "tabs", "name", "notes", "date", "extras", "extra_chips", "seat", "seat_chips",
        "count", "quiet", "rule", "actions", "stops", "ticket", "modal", "chime", "clip",
      ] },
      { id: "photo", component: "Image", url: pixel, description: "Harbour at dusk", variant: "smallFeature" },
      text("title", "### Alpine Express"), text("subtitle", "Direct, `1 h 25 min`", "caption"),
      { id: "tabs", component: "Tabs", tabs: [{ title: "Overview", child: "overview" }, { title: "Seat plan", child: "plan" }] },
      { id: "overview", component: "Row", align: "center", children: ["pin", "platform"] },
      { id: "pin", component: "Icon", name: "locationOn" }, text("platform", "Departs **08:40** from platform 6."), text("plan", "Coach 4"),
      { id: "name", component: "TextField", label: "Passenger", placeholder: "Full name", value: { "@path": "/name" }, "@checks": [
        { condition: { "@call": "required", args: { value: { "@path": "/name" } } }, message: "Enter a passenger name" }] },
      { id: "notes", component: "TextField", label: "Notes", variant: "longText", value: { "@path": "/notes" } },
      { id: "date", component: "DateTimeInput", label: "Departure", enableDate: true, value: { "@path": "/date" } },
      { id: "extras", component: "ChoicePicker", label: "Seats", variant: "multipleSelection", options: seats, value: { "@path": "/extras" } },
      { id: "extra_chips", component: "ChoicePicker", label: "Seats, as chips", variant: "multipleSelection", displayStyle: "chips",
        filterable: true, options: seats, value: { "@path": "/extras" } },
      { id: "seat", component: "ChoicePicker", label: "One seat", options: seats, value: { "@path": "/seat" } },
      { id: "seat_chips", component: "ChoicePicker", label: "One seat, as chips", displayStyle: "chips", options: seats, value: { "@path": "/seat" } },
      { id: "count", component: "Slider", label: "Travelers", min: 1, max: 6, steps: 5, value: { "@path": "/seats" } },
      { id: "quiet", component: "CheckBox", label: "Quiet coach", value: { "@path": "/quiet" } },
      { id: "rule", component: "Divider" },
      { id: "actions", component: "Row", children: ["save", "later", "skip"] },
      ...button("save", "Save", "primary"), ...button("later", "Later"), ...button("skip", "Skip", "borderless"),
      { id: "stops", component: "List", children: { componentId: "stop", path: "/stops" } },
      { id: "stop", component: "Text", text: { "@path": "" } },
      { id: "ticket", component: "Card", child: "ticket_body" },
      { id: "ticket_body", component: "Column", children: ["coach", "facing"] },
      text("coach", "Coach B, seat 12A"), text("facing", "Facing forward", "caption"),
      { id: "modal", component: "Modal", trigger: "rules", content: "rules_body" },
      text("rules", "Fare rules"), text("rules_body", "Refundable until departure."),
      { id: "chime", component: "AudioPlayer", url: "/missing.wav", description: "Departure chime" },
      { id: "clip", component: "Video", url: "/missing.webm" },
    ],
  },
  /** Centered columns, spaced rows and long values, which are the layouts that run out of space first. */
  dense: {
    components: [
      { id: "root", component: "Row", children: ["form", "preview"] },
      { id: "form", component: "Column", weight: 1, children: ["place", "send"] },
      { id: "place", component: "TextField", label: "Destination", value: "Bay Point" },
      { id: "send", component: "Row", children: ["accept", "decline"] },
      ...button("accept", "Add to calendar"), ...button("decline", "Discard"),
      { id: "preview", component: "Card", weight: 1, child: "summary" },
      { id: "summary", component: "Column", align: "center", children: ["heading", "line", "guests", "stats"] },
      text("heading", "#### Reservation"), { id: "line", component: "Divider" },
      { id: "guests", component: "Row", children: ["celebrating", "guest"] },
      text("celebrating", "Celebrating"), text("guest", "Alex Johnson"),
      { id: "stats", component: "Row", justify: "spaceAround", children: ["miles", "time"] },
      text("miles", "3.8 mi"), text("time", "8:09"),
    ],
  },
};

const transport: OmniChatConfig["transport"] = {
  protocol: "custom", async *send() { yield await Promise.resolve({ type: "run-finished" as const }); },
};

interface SurfaceArgs { surface: keyof typeof surfaces; theme: Theme; width: number }

function Surface({ surface, theme, width }: SurfaceArgs) {
  const [processor] = useState(() => {
    const engine = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
    if (!engine.process({ version: "1.0", createSurface: { surfaceId: surface, ...surfaces[surface] } })) {
      throw new Error("The engine rejected the " + surface + " surface");
    }
    return engine;
  });
  return <OmniChatProvider config={{ transport, theme, motionPreset: "none" }}>
    <main style={{ boxSizing: "border-box", maxWidth: width, padding: 20 }}><A2UICanvas processor={processor} surfaceId={surface} /></main>
  </OmniChatProvider>;
}

export default {
  title: "A2UI/Basic Catalog",
  parameters: { layout: "fullscreen" },
  args: { surface: "catalog", theme: "light", width: 1280 } satisfies SurfaceArgs,
  argTypes: {
    surface: { control: "select", options: Object.keys(surfaces) },
    theme: { control: "select", options: ["light", "dark", "high-contrast"] },
  },
};

export const Surfaces = { render: (args: SurfaceArgs) => <Surface key={args.surface} {...args} /> };
