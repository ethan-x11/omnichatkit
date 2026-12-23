import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { A2UIMessageProcessor, evaluateBasicFunction, SurfaceDataModel } from "../../../src/a2ui";
import { Card, Column, Divider, List, Modal, Row, Tabs, type LayoutProps } from "../../../src/a2ui/catalog-basic";
import { OmniMotionProvider } from "../../../src/motion";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
afterEach(() => { vi.restoreAllMocks(); });
const renderChild: LayoutProps["renderChild"] = id => <span>{id}</span>;

test("rows and columns resolve static references, inherit gaps and use direct child weights", () => {
  const processor = new A2UIMessageProcessor();
  expect(processor.process({ version: "1.0", createSurface: { surfaceId: "s", components: [
    { component: "Row", id: "root", children: ["name", "count"] },
    { component: "Text", id: "name", text: "City", "@weight": 2 },
    { component: "Text", id: "count", text: "2", weight: 1 },
  ] } })).toBe(true);
  const surface = processor.getSurface("s");
  if (!surface) throw new Error("Surface missing");
  const { container } = render(<OmniMotionProvider preset="none">
    <Row surface={surface} align="center" justify="spaceBetween" gap={12} renderChild={renderChild}>
      {["name", "count"]}
    </Row>
    <Column justify="stretch" renderChild={renderChild}>{["first", "second"]}</Column>
  </OmniMotionProvider>);
  const row = container.querySelector<HTMLElement>('[data-slot="oc-row"]');
  expect(row?.style.justifyContent).toBe("space-between");
  expect(row?.style.alignItems).toBe("center");
  expect(row?.style.getPropertyValue("--oc-layout-gap")).toBe("12px");
  expect(screen.getByText("name").parentElement?.style.flexGrow).toBe("2");
  expect(screen.getByText("count").parentElement?.style.flexGrow).toBe("1");
  expect(screen.getByText("first").parentElement?.style.flexGrow).toBe("1");
  expect(screen.getByText("first").closest('[data-slot="oc-column"]')).toBeTruthy();
});

test("templates subscribe to model updates, scope @index and propagate the parent through static children", async () => {
  const model = new SurfaceDataModel({ trips: [{ stops: ["Kyoto", "Osaka"] }] });
  const surface = { model, getComponent: () => undefined };
  const template = { path: "/trips", index: 0 };
  const indices: Promise<unknown>[] = [];
  const { rerender } = render(<List surface={surface} template={template} renderChild={(id, scope) => {
    if (!scope) throw new Error("Missing scope");
    indices.push(evaluateBasicFunction({ "@call": "@index" }, { model, template: scope }));
    const stop = model.read(scope.path + "/" + String(scope.index));
    return <span>{id} {typeof stop === "string" && stop}</span>;
  }}>{{ componentId: "stop", path: "stops" }}</List>);
  expect(screen.getByText("stop Osaka")).toBeTruthy();
  expect(await Promise.all(indices)).toEqual([0, 1]);
  act(() => { model.update({ path: "/trips/0/stops/0", value: null }); });
  expect(screen.queryByText("stop Kyoto")).toBeNull();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  const child = vi.fn(renderChild);
  rerender(<Column template={template} renderChild={child}>{["label"]}</Column>);
  expect(child).toHaveBeenCalledWith("label", template);
  rerender(<Row surface={surface} renderChild={child}>{{ componentId: "stop", path: "/missing" }}</Row>);
  expect(child).not.toHaveBeenCalledWith("stop", expect.anything());
});

test.each(["vertical", "horizontal"] as const)("List only virtualizes above 100 items in %s mode", direction => {
  // jsdom reports zero layout dimensions. Supply a viewport and measured item sizes.
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(640);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(160);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
  const ids = Array.from({ length: 101 }, (_, i) => "item" + String(i));
  const view = (count: number) => <List direction={direction} renderChild={renderChild}>{ids.slice(0, count)}</List>;
  const { rerender } = render(view(100));
  expect(screen.getAllByRole("listitem")).toHaveLength(100);
  rerender(view(101));
  expect(screen.getByRole("region").dataset.orientation).toBe(direction);
  expect(screen.getAllByRole("listitem").length).toBeLessThan(100);
  expect(screen.getByText("item0").closest('[role="listitem"]')?.getAttribute("aria-setsize")).toBe("101");
  rerender(view(2));
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});

test("Tabs retain the selected child and mounted form state across title changes and reordering", () => {
  const view = (tabs: { child: string; title: string }[]) => <Tabs tabs={tabs} renderChild={id => <input aria-label={id} />} />;
  const a = { title: "A", child: "first" };
  const b = { title: "B", child: "second" };
  const { rerender } = render(view([a, b]));
  fireEvent.keyDown(screen.getByRole("tab", { name: "A" }), { key: "ArrowRight" });
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "second" });
  fireEvent.change(input, { target: { value: "edited" } });
  rerender(view([{ ...b, title: "Updated" }, a]));
  const updated = screen.getByRole("tab", { name: "Updated", selected: true });
  expect(updated.tabIndex).toBe(0);
  expect(updated.querySelector('[data-slot="oc-tab-indicator"]')).toBeTruthy();
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("edited");
  rerender(view([a]));
  expect(screen.getByRole("tab", { selected: true }).textContent).toBe("A");
});

test("Card shares UI depth and Divider exposes both separator orientations", () => {
  const { container } = render(<Card child="inside" renderChild={() =>
    <Card child="body" renderChild={() => <><Divider /><Divider axis="vertical" /></>} />} />);
  expect([...container.querySelectorAll<HTMLElement>('[data-slot="oc-card"]')].map(el =>
    el.style.getPropertyValue("--oc-card-depth"))).toEqual(["0", "1"]);
  expect(screen.getAllByRole("separator").map(el => el.dataset.orientation)).toEqual(["horizontal", "vertical"]);
});

test("Modal renders a single inline button, defers content and restores focus on Escape", () => {
  const child = vi.fn((id: string) => <button type="button">{id}</button>);
  render(<Modal title="Details" trigger="Show" content="Action" renderChild={child} />);
  expect(child).toHaveBeenCalledTimes(1);
  const trigger = screen.getByRole("button", { name: "Show" });
  expect(trigger.parentElement?.closest("button")).toBeNull();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Details" });
  expect(within(dialog).getByRole("button", { name: "Action" })).toBeTruthy();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
