import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { A2UICanvas, OmniChatProvider, useOmniChat, type TelemetrySink, type TransportAdapter } from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { basicCatalog } from "../../../src/a2ui/catalog-basic";
import type { AuditEvent } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

const stops = [{ surfaceId: "out", title: "Outbound" }, { surfaceId: "back", title: "Return" }];
function setup() {
  const onMessage = vi.fn();
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]), onMessage });
  for (const { surfaceId, title } of stops) {
    expect(processor.process({ version: "1.0", createSurface: {
      surfaceId, dataModel: { name: title }, components: [
        { id: "root", component: "Column", children: ["title", "field", "late"] },
        { id: "title", component: "Text", text: { "@path": "/name" } },
        { id: "field", component: "TextField", label: "Passenger", value: { "@path": "/name" } },
      ],
    } })).toBe(true);
  }
  return { processor, onMessage };
}

test("inline renders the live root, deferred children, edits and deletion", () => {
  const { processor } = setup();
  const view = <A2UICanvas processor={processor} surfaceId="out" />;
  expect(renderToStaticMarkup(view)).toContain("Outbound");
  const { container } = render(view);
  expect(screen.getByText("Outbound")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Alex" } });
  expect(screen.getByText("Alex")).toBeTruthy();
  act(() => { processor.process({ version: "1.0", updateComponents: {
    surfaceId: "out", components: [{ id: "late", component: "Text", text: "Arrived" }],
  } }); });
  expect(screen.getByText("Arrived")).toBeTruthy();
  act(() => { processor.process({ version: "1.0", deleteSurface: { surfaceId: "out" } }); });
  expect(container.textContent).toBe("");
});

test("tabs preserve independent edits, support arrow keys and remove deleted surfaces", () => {
  const { processor } = setup();
  render(<A2UICanvas mode="tabs" processor={processor} surfaces={stops} />);
  const tab = screen.getByRole("tab", { name: "Outbound" });
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Alex" } });
  fireEvent.keyDown(tab, { key: "ArrowRight" });
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Return");
  fireEvent.click(tab);
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Alex");
  act(() => { processor.process({ version: "1.0", deleteSurface: { surfaceId: "out" } }); });
  expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Return");
  act(() => { processor.dispose(); });
  expect(screen.queryByRole("tablist")).toBeNull();
});

test("modal opens on demand, closes on Escape and restores focus", () => {
  const { processor } = setup();
  const changed = vi.fn();
  render(<A2UICanvas mode="modal" title="Ticket" processor={processor} surfaceId="out" onOpenChange={changed} />);
  const trigger = screen.getByRole("button", { name: "Ticket" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Ticket" });
  expect(within(dialog).getByRole("textbox")).toBeTruthy();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(changed.mock.calls).toEqual([[true], [false]]);
  expect(document.activeElement).toBe(trigger);
});

test("docked layout keeps the host mounted and clamps keyboard resizing", () => {
  const { processor } = setup();
  render(<A2UICanvas mode="docked" title="Ticket" processor={processor} surfaceId="out">
    <input aria-label="Message" />
  </A2UICanvas>);
  const handle = screen.getByRole("separator", { name: "Resize Ticket" });
  const host = screen.getByLabelText("Message");
  expect(handle.getAttribute("aria-valuenow")).toBe("45");
  for (const [key, expected] of [["ArrowLeft", "50"], ["Home", "25"], ["ArrowRight", "25"], ["End", "75"]]) {
    fireEvent.keyDown(handle, { key });
    expect(handle.getAttribute("aria-valuenow")).toBe(expected);
  }
  expect(screen.getByLabelText("Message")).toBe(host);
  fireEvent.change(host, { target: { value: "Unsent draft" } });
  act(() => { processor.process({ version: "1.0", deleteSurface: { surfaceId: "out" } }); });
  expect(screen.queryByRole("separator")).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>("Message").value).toBe("Unsent draft");
});

test("late surfaces render in a mounted canvas and duplicate tab identities are rejected", () => {
  const { processor } = setup();
  render(<A2UICanvas processor={processor} surfaceId="future" />);
  act(() => { processor.process({ version: "1.0", createSurface: {
    surfaceId: "future", components: [{ id: "root", component: "Text", text: "Ready" }],
  } }); });
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(() => render(<A2UICanvas processor={processor} mode="tabs" surfaces={[...stops, ...stops]} />)).toThrow(/duplicate/i);
});

test("nested templates resolve scoped labels and calls and write to the selected row", async () => {
  const { processor } = setup();
  const surfaceId = "group";
  expect(processor.process({ version: "1.0", createSurface: {
    surfaceId, dataModel: { people: [{ name: "Alex" }, { name: "Lee" }] }, components: [
      { id: "root", component: "List", children: { componentId: "row", path: "/people" } },
      { id: "row", component: "Column", children: ["name", "seat"] },
      { id: "name", component: "Text", text: { "@call": "@index" } },
      { id: "seat", component: "TextField", label: { "@path": "name" }, value: { "@path": "seat" } },
    ],
  } })).toBe(true);
  render(<A2UICanvas processor={processor} surfaceId={surfaceId} />);
  await screen.findByText("1");
  fireEvent.change(screen.getByLabelText("Lee"), { target: { value: "34A" } });
  expect(processor.getSurface(surfaceId)?.model.read("/people/1/seat")).toBe("34A");
  expect(screen.getByLabelText<HTMLInputElement>("Alex").value).toBe("");
  await screen.findByText("0");
});

test("a catalog button inside a surface opens its own modal and dispatches one event", async () => {
  const { processor, onMessage } = setup();
  const surfaceId = "out";
  expect(processor.process({ version: "1.0", updateComponents: { surfaceId, components: [
    { id: "root", component: "Modal", trigger: "show", content: "title" },
    { id: "show", component: "Button", action: { event: { name: "view" } }, child: "label" },
    { id: "label", component: "Text", text: "Open ticket" },
  ] } })).toBe(true);
  render(<A2UICanvas processor={processor} surfaceId={surfaceId} />);
  fireEvent.click(screen.getByRole("button", { name: "Open ticket" }));
  expect(within(screen.getByRole("dialog")).getByText("Outbound")).toBeTruthy();
  await waitFor(() => { expect(onMessage).toHaveBeenCalledOnce(); });
});

test("dynamic tab titles and options update without changing choice values or the wire record", () => {
  const { processor } = setup();
  const surfaceId = "out";
  const label = { "@path": "/name" };
  expect(processor.process({ version: "1.0", updateComponents: { surfaceId, components: [
    { id: "root", component: "Tabs", tabs: [{ title: label, child: "choices" }] },
    { id: "choices", component: "ChoicePicker", options: [{ label, value: "a" }, { label: "Other", value: "b" }],
      value: { "@path": "/choice" } },
  ] } })).toBe(true);
  render(<A2UICanvas processor={processor} surfaceId={surfaceId} />);
  const model = processor.getSurface(surfaceId)?.model;
  act(() => { model?.update({ path: "/name", value: "Jordan" }); });
  expect(screen.getByRole("tab").textContent).toBe("Jordan");
  fireEvent.click(screen.getByRole("checkbox", { name: "Jordan" }));
  expect(model?.read("/choice")).toEqual(["a"]);
  expect(processor.getSurface(surfaceId)?.root?.tabs).toEqual([{ title: label, child: "choices" }]);
});

test("a late computed label cannot overwrite a newer reply", async () => {
  const { processor } = setup();
  const surfaceId = "out";
  let finish!: (text: string) => void;
  const stale = new Promise<string>(resolve => { finish = resolve; });
  const bind = vi.spyOn(processor, "bind").mockReturnValueOnce(stale).mockResolvedValueOnce("Current");
  expect(processor.process({ version: "1.0", updateComponents: { surfaceId, components: [
    { id: "root", component: "Text", text: { "@call": "lookup" } },
  ] } })).toBe(true);
  render(<A2UICanvas processor={processor} surfaceId={surfaceId} />);
  act(() => { processor.getSurface(surfaceId)?.model.update({ path: "/name", value: "New" }); });
  await screen.findByText("Current");
  await act(async () => { finish("Old"); await stale; });
  expect(screen.queryByText("Old")).toBeNull();
  expect(bind).toHaveBeenCalledTimes(2);
});

test("a catalog button opens web links only during a user action and records a hashed audit", async () => {
  const open = vi.fn();
  const activation = { isActive: true };
  vi.stubGlobal("open", open);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { userActivation: activation }));
  const recordAudit = vi.fn<NonNullable<TelemetrySink["recordAudit"]>>();
  const telemetry: TelemetrySink = {
    recordAudit, recordMetric() { /* Not under test. */ }, startSpan: () => ({ end() { /* Not under test. */ } }),
  };
  function Links() {
    const { processor } = useOmniChat();
    const [ready] = useState(() => processor.process({ version: "1.0", createSurface: { surfaceId: "links", components: [
      { id: "root", component: "Column", children: ["map", "script"] },
      ...["map", "script"].flatMap(id => [
        { id, component: "Button", child: id + "Label", action: { functionCall: { "@call": "openUrl", args: {
          url: id === "map" ? "https://example.com/map" : "javascript:alert(1)" } } } },
        { id: id + "Label", component: "Text", text: id },
      ]),
    ] } }));
    return ready && <A2UICanvas processor={processor} surfaceId="links" />;
  }
  const transport: TransportAdapter = { protocol: "custom", async *send() { yield await Promise.resolve({ type: "run-finished" }); } };
  render(<OmniChatProvider config={{ transport, telemetry }}><Links /></OmniChatProvider>);
  try {
    fireEvent.click(screen.getByRole("button", { name: "map" }));
    await waitFor(() => { expect(recordAudit).toHaveBeenCalledOnce(); });
    expect(open.mock.calls).toEqual([["https://example.com/map", "_blank", "noopener,noreferrer"]]);
    expect(recordAudit.mock.calls[0]?.[0]).toMatchObject({ eventType: "openUrl", actor: "user" });
    expect(JSON.stringify(recordAudit.mock.calls)).not.toContain("example.com");
    fireEvent.click(screen.getByRole("button", { name: "script" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Action failed");
    activation.isActive = false;
    fireEvent.click(screen.getByRole("button", { name: "map" }));
    await waitFor(() => { expect(screen.getAllByRole("alert")).toHaveLength(2); });
    expect(open).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("one URL policy covers the links and media of a surface, and surface actions are audited", async () => {
  const open = vi.fn();
  vi.stubGlobal("open", open);
  vi.stubGlobal("navigator", { userActivation: { isActive: true } });
  const recordAudit = vi.fn<(event: AuditEvent) => void>();
  const sendProtocolEnvelope = vi.fn<NonNullable<TransportAdapter["sendProtocolEnvelope"]>>().mockResolvedValue([]);
  const urlPolicy = vi.fn((url: string) => new URL(url).host === "rail.example");
  const button = (id: string, action: object) => [{ id, component: "Button", child: id + "Label", action },
    { id: id + "Label", component: "Text", text: id }];
  const link = (url: string) => ({ functionCall: { "@call": "openUrl", args: { url } } });
  function Links() {
    const { processor } = useOmniChat();
    const [ready] = useState(() => processor.process({ version: "1.0", createSurface: { surfaceId: "policy", components: [
      { id: "root", component: "Column", children: ["map", "other", "book", "good", "bad"] },
      ...button("map", link("https://rail.example/map")), ...button("other", link("https://other.example/")),
      ...button("book", { event: { name: "book" } }),
      { id: "good", component: "Image", url: "https://rail.example/a.png", description: "Allowed" },
      { id: "bad", component: "Image", url: "https://other.example/a.png", description: "Blocked" },
    ] } }));
    return ready && <A2UICanvas processor={processor} surfaceId="policy" />;
  }
  const transport: TransportAdapter = { protocol: "custom", sendProtocolEnvelope,
    async *send() { yield await Promise.resolve({ type: "run-finished" }); } };
  render(<OmniChatProvider config={{ transport, urlPolicy,
    telemetry: { recordAudit, recordMetric: vi.fn(), startSpan: () => ({ end: vi.fn() }) } }}><Links /></OmniChatProvider>);
  try {
    expect(screen.getByRole("img", { name: "Allowed" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Blocked" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "other" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Action failed");
    expect(recordAudit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "map" }));
    await waitFor(() => { expect(recordAudit).toHaveBeenCalledOnce(); });
    expect(open.mock.calls).toEqual([["https://rail.example/map", "_blank", "noopener,noreferrer"]]);
    fireEvent.click(screen.getByRole("button", { name: "book" }));
    await waitFor(() => { expect(sendProtocolEnvelope).toHaveBeenCalledOnce(); });
    expect(recordAudit.mock.calls.map(([event]) => event.eventType)).toEqual(["openUrl", "action"]);
    expect(urlPolicy).toHaveBeenCalledWith("https://rail.example/map", { sessionId: "" });
  } finally {
    vi.unstubAllGlobals();
  }
});
