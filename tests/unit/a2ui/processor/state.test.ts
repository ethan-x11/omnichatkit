import { expect, test, vi } from "vitest";
import {
  A2UIMessageProcessor, CatalogRegistry, type A2UISurfaceState, type Component,
} from "../../../../src/a2ui";
import { basicCatalog } from "../../../../src/a2ui/catalog-basic/catalog";

const components: Component[] = [
  { id: "root", component: "Column", children: ["title", "city"] },
  { id: "title", component: "Text", text: { "@path": "/title" } },
  { id: "city", component: "TextField", label: "City", value: { "@path": "/trip/city" } },
];
const create = (extra: object = {}) => ({ version: "1.0", createSurface: {
  surfaceId: "form", sendDataModel: true, components, dataModel: { title: "Trip", trip: { city: "Oslo" } }, ...extra } });
function state(processor: A2UIMessageProcessor, id = "form") {
  const value = processor.getSurfaceState(id);
  if (!value) throw new Error("Expected a surface");
  return value;
}

test("a surface returns exactly as it was left, also through JSON", () => {
  const processor = new A2UIMessageProcessor();
  expect(processor.getSurfaceState("form")).toBeUndefined();
  processor.process(create());
  processor.process({ version: "1.0", updateComponents: { surfaceId: "form", components: [
    { id: "title", component: "Text", text: "Your trip" }, { id: "spare", component: "Text", text: "Not placed yet" }] } });
  processor.getSurface("form")?.model.update({ path: "/trip/city", value: "Rome" });
  const saved = state(processor);
  expect(saved).toMatchObject({ surfaceId: "form", sendDataModel: true, dataModel: { title: "Trip", trip: { city: "Rome" } } });
  expect([...saved.componentsById.keys()]).toEqual(["root", "title", "city", "spare"]);

  const json = JSON.parse(JSON.stringify(saved)) as A2UISurfaceState;
  expect(json.componentsById).toEqual(Object.fromEntries(saved.componentsById));
  for (const input of [saved, json]) {
    const next = new A2UIMessageProcessor();
    const changed = vi.fn();
    next.subscribe("form", changed);
    expect(next.restoreSurface(input)).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(state(next)).toEqual(saved);
    expect(next.getSurface("form")?.root).toEqual(components[0]);
  }
  // The caller owns its copy.
  saved.dataModel.trip = null;
  expect(processor.getSurface("form")?.model.read("/trip/city")).toBe("Rome");
});

test("an empty surface can be saved before its components arrive", () => {
  const processor = new A2UIMessageProcessor();
  processor.process({ version: "1.0", createSurface: { surfaceId: "form" } });
  const next = new A2UIMessageProcessor();
  expect(next.restoreSurface(state(processor))).toBe(true);
  expect(next.process({ version: "1.0", updateComponents: { surfaceId: "form", components } })).toBe(true);
});

test("restoring refuses bad data without telling the agent, and never replaces an open surface", () => {
  const onMessage = vi.fn();
  const recordMetric = vi.fn();
  const processor = new A2UIMessageProcessor({ onMessage, registry: new CatalogRegistry([basicCatalog]),
    telemetry: { startSpan: () => undefined, recordMetric } });
  processor.process(create());
  const saved = state(processor);
  const id = { surfaceId: "other" };
  const invalid = [
    { ...saved, ...id, catalogId: "urn:removed" }, { ...saved, ...id, dataModel: [] }, { ...saved, ...id, componentsById: null },
    { ...saved, ...id, componentsById: { root: { id: "root", component: "Unknown" } } },
    { ...saved, ...id, componentsById: { root: { id: "root", component: "Column", children: ["root"] } } },
    null, "form", {},
  ];
  for (const input of invalid) expect(processor.restoreSurface(input as unknown as A2UISurfaceState)).toBe(false);
  expect(processor.getSurface("other")).toBeUndefined();
  processor.getSurface("form")?.model.update({ path: "/title", value: "Open" });
  expect(processor.restoreSurface(saved)).toBe(false);
  expect(processor.getSurface("form")?.model.read("/title")).toBe("Open");
  expect(onMessage).not.toHaveBeenCalled();
  expect(recordMetric.mock.calls.filter(([name]) => name === "a2ui.frame.dropped_count")).toHaveLength(invalid.length + 1);
  processor.process(create());
  expect(onMessage).toHaveBeenCalledTimes(1);
});

const secret = (id: string, path: string): Component =>
  ({ id, component: "TextField", label: id, variant: "obscured", value: { "@path": path } });

test("password fields are left out, also in lists and after the field is gone", () => {
  const processor = new A2UIMessageProcessor();
  processor.process(create({ components: [
    { id: "root", component: "Column", children: ["login", "guests", "missing"] }, secret("login", "/account/password"),
    secret("missing", "/never/typed"),
    { id: "guests", component: "List", children: { componentId: "guest", path: "/guests" } },
    { id: "guest", component: "Column", children: ["name", "pin", "keys"] },
    { id: "name", component: "TextField", label: "Name", value: { "@path": "name" } }, secret("pin", "pin"),
    { id: "keys", component: "List", children: { componentId: "key", path: "keys" } }, secret("key", ""),
  ], dataModel: {
    account: { user: "ana", password: "p1" }, pin: "a label, not a password",
    guests: [{ name: "Ana", pin: "1234", keys: ["k1"] }, { name: "Ben", pin: "9876", keys: ["k2", "k3"] }],
  } }));
  const expected = {
    account: { user: "ana", password: "" }, pin: "a label, not a password",
    guests: [{ name: "Ana", pin: "", keys: [""] }, { name: "Ben", pin: "", keys: ["", ""] }],
  };
  expect(state(processor).dataModel).toEqual(expected);
  expect(processor.getSurface("form")?.model.read("/account/password")).toBe("p1");
  // The next step of a form reuses the component IDs, but its data stays.
  processor.process({ version: "1.0", updateComponents: { surfaceId: "form", components: [
    { id: "root", component: "Text", text: "Done" }, { id: "login", component: "Text", text: "Welcome" },
    { id: "guest", component: "Text", text: "Guest" }] } });
  expect(state(processor).dataModel).toEqual(expected);
});
