import { expect, test, vi } from "vitest";
import { A2UIMessageProcessor, validateRendererToAgent, type Component } from "../../../../src/a2ui";

const text = (id: string): Component => ({ component: "Text", id, text: id });
const create = { version: "1.0", createSurface: { surfaceId: "demo" } };
const remove = { version: "1.0", deleteSurface: { surfaceId: "demo" } };
const update = (...components: Component[]) => ({ version: "1.0", updateComponents: { surfaceId: "demo", components } });
const write = (value: unknown, path = "/") => ({ version: "1.0", updateDataModel: { surfaceId: "demo", value, path } });

test("surface subscribers see committed roots and unchanged siblings keep identity", () => {
  const processor = new A2UIMessageProcessor();
  const all = vi.fn();
  const title = vi.fn();
  const stop = processor.subscribe("demo", all);
  processor.subscribe("demo", title, "title");
  processor.process(create);
  const surface = () => processor.getSurface("demo");
  expect(surface()?.root).toBeUndefined();
  expect(surface()?.sendDataModel).toBe(false);
  expect(surface()?.catalogId).toBe("https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json");
  const children = ["title", "other"];
  processor.process(update({ id: "root", component: "Column", children }, text("other")));
  const previous = surface();
  children.push("root");
  expect(previous?.root?.children).toEqual(["title", "other"]);
  expect(Object.isFrozen(previous?.root?.children)).toBe(true);
  expect(title).not.toHaveBeenCalled();
  processor.process(update(text("title")));
  expect(surface()?.getComponent("other")).toBe(previous?.getComponent("other"));
  expect(surface()?.root).toBe(previous?.root);
  const first = surface()?.getComponent("title");
  processor.process(update({ ...text("title"), text: "Updated" }));
  expect(surface()?.getComponent("title")).not.toBe(first);
  expect(surface()?.getComponent("title")?.text).toBe("Updated");
  expect(title).toHaveBeenCalledTimes(2);
  expect(all).toHaveBeenCalledTimes(4);
  stop();
  processor.process(remove);
  expect(all).toHaveBeenCalledTimes(4);
  expect(title).toHaveBeenCalledTimes(3);
});

test("template and tab links defer independently, including custom catalog extensions", () => {
  const onWarning = vi.fn();
  const processor = new A2UIMessageProcessor({ onWarning });
  processor.process(create);
  expect(processor.process(update({ component: "Tabs", id: "root", tabs: [] }))).toBe(false);
  expect(processor.process(update(
    { component: "Tabs", id: "root", tabs: [{ title: "Trips", child: "list" }] },
    { component: "List", id: "list", children: { componentId: "trip", path: "/trips" } },
    { component: "Custom", id: "extension", "@catalogId": "custom", tabs: [null, 1, []] },
  ))).toBe(true);
  processor.finishTurn();
  expect(onWarning).toHaveBeenCalledExactlyOnceWith("demo", "trip");
  expect(processor.process(update(text("trip")))).toBe(true);
  processor.finishTurn();
  expect(onWarning).toHaveBeenCalledOnce();
});

test("failed batches preserve the previous graph and send valid renderer errors", () => {
  const onMessage = vi.fn();
  const processor = new A2UIMessageProcessor({ maxComponentsPerSurface: 2, onMessage });
  expect(() => new A2UIMessageProcessor({ maxComponentsPerSurface: 0 })).toThrow(RangeError);
  expect(processor.process(update(text("a")))).toBe(false);
  expect(processor.process(write({}))).toBe(false);
  expect(processor.process(create)).toBe(true);
  const card = { id: "root", component: "Card", child: "a" };
  expect(processor.process(update(card, text("a")))).toBe(true);
  const before = processor.getSurface("demo");
  for (const message of [
    create, update(text("b")), update(text("a"), text("a")), update({ ...card, id: "a" }),
    update(text("a"), text("b"), text("c")), write(1, "/__proto__/x"), write(2),
  ]) {
    expect(processor.process(message)).toBe(false);
    expect(processor.getSurface("demo")).toBe(before);
  }
  expect(onMessage).toHaveBeenCalledTimes(9);
  for (const [message] of onMessage.mock.calls) expect(validateRendererToAgent(message)).toBe(true);
  expect(processor.process(update(text("a")))).toBe(true);
  expect(processor.process({ version: "0.9" })).toBe(false);
  expect(processor.process(null)).toBe(false);
  expect(processor.process({ version: "1.0", createSurface: { surfaceId: 2 } })).toBe(false);
  expect(processor.process({ version: "1.0", createSurface: { surfaceId: "x", theme: {} } })).toBe(false);
  expect(onMessage).toHaveBeenCalledTimes(10);
  expect(processor.process({ version: "1.0", agentFunctionResponse: { functionCallId: "a", value: true } })).toBe(false);
});

test("graph listener failures do not prevent other consumers from observing a commit", () => {
  const processor = new A2UIMessageProcessor();
  const committed = vi.fn();
  processor.subscribe("demo", () => { throw new Error("listener failed"); });
  processor.subscribe("demo", committed);
  expect(() => processor.process(create)).toThrow(AggregateError);
  expect(committed).toHaveBeenCalledOnce();
  expect(processor.getSurface("demo")).toBeDefined();
  processor.process({ version: "1.0", createSurface: { surfaceId: "other" } });
  expect(() => { processor.dispose(); }).toThrow(AggregateError);
  expect(processor.getSurface("other")).toBeUndefined();
});

test("surface lifetime covers pending calls and resets on ID reuse", async () => {
  const processor = new A2UIMessageProcessor();
  processor.process(create);
  const old = processor.getSurface("demo");
  await expect(processor.trackCall("demo", Promise.resolve(42))).resolves.toBe(42);
  await expect(processor.trackCall("demo", Promise.reject(new Error("offline")))).rejects.toThrow("offline");
  const pending = processor.trackCall("demo", new Promise(() => undefined));
  processor.process(remove);
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await expect(processor.trackCall("demo", Promise.resolve(1))).rejects.toThrow();
  expect(old?.signal.aborted).toBe(true);
  expect(() => old?.model.update({ value: {} })).toThrow(/disposed/);
  expect(processor.process(remove)).toBe(true);
  processor.process(create);
  expect(processor.getSurface("demo")?.signal.aborted).toBe(false);
  processor.dispose();
  expect(processor.getSurface("demo")).toBeUndefined();
});

test("turn diagnostics deduplicate unresolved links and disappear after streaming completes", () => {
  const onWarning = vi.fn();
  const processor = new A2UIMessageProcessor({ onWarning });
  processor.process(create);
  processor.finishTurn();
  expect(onWarning).toHaveBeenCalledWith("demo", "root");
  processor.process(update({ component: "Modal", id: "root", trigger: "button", content: "button" }));
  expect(onWarning).toHaveBeenCalledTimes(1);
  processor.finishTurn();
  expect(onWarning).toHaveBeenCalledTimes(2);
  expect(onWarning).toHaveBeenLastCalledWith("demo", "button");
  processor.process(update(text("button")));
  processor.finishTurn();
  expect(onWarning).toHaveBeenCalledTimes(2);
});

test("data limits reject a create or update atomically and listener failures remain visible", () => {
  const processor = new A2UIMessageProcessor({ maxDataModelBytes: 12 });
  expect(processor.process({ version: "1.0", createSurface: { surfaceId: "demo", dataModel: { long: "12345" } } })).toBe(false);
  expect(processor.getSurface("demo")).toBeUndefined();
  processor.process(create);
  expect(processor.process(write({ long: "12345" }))).toBe(false);
  const model = processor.getSurface("demo")?.model;
  expect(model?.read()).toEqual({});
  model?.subscribe("/", () => { throw new Error("listener"); });
  expect(() => processor.process(write({ a: 1 }))).toThrow(AggregateError);
  expect(model?.read()).toEqual({ a: 1 });
});
