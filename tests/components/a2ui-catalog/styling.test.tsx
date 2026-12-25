import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vitest";
import { A2UICanvas, OmniChatProvider, type A2UIClassNames, type OmniChatConfig } from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { BasicCatalogContext, basicCatalog } from "../../../src/a2ui/catalog-basic";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
afterEach(cleanup);

const invalid = { "@checks": [{ condition: { "@path": "/ok" }, message: "Check this" }] };
const options = [{ label: "One", value: "1" }, { label: "Two", value: "2" }];
const label = { id: "label", component: "Text", text: "Label" };
const action = { event: { name: "save" } };

/** One invalid sample per component, and the selector for every part a host can name. */
const samples: Record<keyof A2UIClassNames, { fields: Record<string, unknown>; parts: Record<string, string> }> = {
  Text: { fields: { text: "Hello" }, parts: {} },
  Image: { fields: { url: "/a.jpg" }, parts: { image: "img" } },
  Icon: { fields: { name: "call" }, parts: {} },
  Video: { fields: { url: "/a.webm" }, parts: {} },
  AudioPlayer: { fields: { url: "/a.wav", description: "Chime" }, parts: { title: '[data-slot="oc-audio-title"]', player: "audio" } },
  Row: { fields: { children: ["label"] }, parts: { item: '[data-slot="oc-item"]' } },
  Column: { fields: { children: ["label"] }, parts: { item: '[data-slot="oc-item"]' } },
  List: { fields: { children: ["label"] }, parts: { list: '[role="list"]', item: '[role="listitem"]' } },
  Card: { fields: { child: "label" }, parts: {} },
  Tabs: { fields: { tabs: [{ title: "A", child: "label" }] }, parts: {
    list: '[role="tablist"]', tab: '[role="tab"]', indicator: '[data-slot="oc-tab-indicator"]', panel: '[role="tabpanel"]' } },
  Modal: { fields: { trigger: "open", content: "label" }, parts: { content: '[data-slot="oc-modal-content"]' } },
  Divider: { fields: {}, parts: {} },
  Button: { fields: { child: "label", action }, parts: {} },
  TextField: { fields: { label: "Name", value: "" }, parts: { label: '[data-slot="oc-field-label"]', input: "input" } },
  CheckBox: { fields: { label: "Quiet", value: true }, parts: { label: '[data-slot="oc-choice-label"]', input: "input" } },
  ChoicePicker: { fields: { label: "Seat", value: ["1"], options, filterable: true }, parts: {
    label: "legend", filter: '[type="search"]', options: '[data-slot="oc-options"]', option: '[data-slot="oc-choice"]',
    input: '[type="radio"]' } },
  Slider: { fields: { label: "Seats", value: 2, max: 4 }, parts: { label: '[data-slot="oc-field-label"]', input: '[type="range"]' } },
  DateTimeInput: { fields: { label: "Date", value: "", enableDate: true }, parts: {
    label: '[data-slot="oc-field-label"]', input: '[type="date"]' } },
};

function setup(component: string, fields: Record<string, unknown>) {
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
  expect(processor.process({ version: "1.0", createSurface: { surfaceId: "s", dataModel: { ok: false }, components: [
    { id: "root", component, ...fields }, label, { id: "open", component: "Button", child: "label", action },
  ] } })).toBe(true);
  return processor;
}

const transport: OmniChatConfig["transport"] = { protocol: "custom", async *send() { yield await Promise.resolve({ type: "run-finished" as const }); } };
function show(processor: A2UIMessageProcessor, config: Partial<OmniChatConfig> = {}, a2uiClassNames?: A2UIClassNames) {
  return render(<OmniChatProvider config={{ transport, motionPreset: "none", ...config }}>
    <A2UICanvas processor={processor} surfaceId="s" {...(a2uiClassNames && { a2uiClassNames })} />
  </OmniChatProvider>);
}

test.each(Object.entries(samples))("%s passes host classes to its root, error and every named part", async (component, { fields, parts }) => {
  const names = ["root", "error", ...Object.keys(parts)];
  const map = { [component]: Object.fromEntries(names.map(part => [part, "host-" + part])) };
  const { container } = show(setup(component, { ...fields, ...invalid }), { a2uiClassNames: map });
  await screen.findByText("Check this");
  if (component === "Modal") fireEvent.click(screen.getByRole("button"));
  const selectors: Record<string, string> = { ...parts, root: `[data-a2ui="${component}"]`, error: '[data-slot="oc-field-error"]' };
  for (const part of names) {
    const styled = [...container.querySelectorAll(".host-" + part)];
    expect(styled.length, part).toBeGreaterThan(0);
    for (const element of styled) expect(element.matches(selectors[part] ?? ""), part).toBe(true);
  }
});

test("a string styles the root and a canvas entry replaces only the provider's entry for that component", () => {
  const { container } = show(setup("Card", { child: "label" }),
    { a2uiClassNames: { Card: "provider-card", Text: "provider-text" } }, { Card: { root: "canvas-card" } });
  expect(container.querySelector('[data-a2ui="Card"]')?.className).toBe("canvas-card");
  expect(container.querySelector('[data-a2ui="Text"]')?.className).toBe("provider-text");
});

test("agents cannot send classes, styles or host-only props", () => {
  const processor = setup("Card", { child: "label" });
  const rendered = Object.entries(samples).map(([component, { fields }]) => {
    const item = { id: "x", component, ...fields, className: "evil", style: { color: "red" }, a2uiClassNames: { Text: "evil" } };
    return <BasicCatalogContext key={component} value={{ processor, surfaceId: "s", renderChild: id => id }}>
      {basicCatalog.components[component]?.(item) as ReactNode}
    </BasicCatalogContext>;
  });
  const { container } = render(<>{rendered}</>);
  expect(container.querySelectorAll("[data-a2ui]").length).toBeGreaterThanOrEqual(Object.keys(samples).length);
  expect(container.innerHTML).not.toMatch(/evil|color:\s*red/u);
});

test.each(Object.entries(samples))("%s leaves every visual property to the stylesheet", (component, { fields }) => {
  const { container } = show(setup(component, fields));
  if (component === "Modal") fireEvent.click(screen.getByRole("button"));
  // Custom properties carry data for the stylesheet. Motion animates opacity and transform.
  const inline = [...container.querySelectorAll<HTMLElement>("[data-omnichat-root] [style]")]
    .flatMap(element => Array.from(element.style)).filter(name => !/^(--oc-|opacity$|transform)/u.test(name));
  expect(inline).toEqual([]);
});

test("a button spinner accepts a host class while its action runs", async () => {
  const processor = setup("Button", { child: "label", action: { functionCall: { "@call": "reserve" } } });
  show(processor, { a2uiClassNames: { Button: { spinner: "host-spinner" } } });
  fireEvent.click(screen.getByRole("button"));
  expect((await screen.findByRole("status", { name: "Working" })).className).toBe("host-spinner");
});
