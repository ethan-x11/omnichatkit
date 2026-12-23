import { expect, test, vi } from "vitest";
import {
  A2UIMessageProcessor, evaluateDynamic, validateAgentToRenderer, validateRendererToAgent,
  type A2UIRendererToAgentMessage, type Component,
} from "../../../src/a2ui";

const surfaceId = "travel";
const create = { version: "1.0", createSurface: { surfaceId } };
const remove = { version: "1.0", deleteSurface: { surfaceId } };
const update = (...components: Component[]) => ({ version: "1.0", updateComponents: { surfaceId, components } });

test("inline model is visible on first mount, deletion is idempotent and IDs are reusable", async () => {
  const onMessage = vi.fn();
  const processor = new A2UIMessageProcessor({ onMessage });
  const binding = { "@path": "/city" };
  const mounted: Promise<string | null>[] = [];
  processor.subscribe(surfaceId, () => {
    const surface = processor.getSurface(surfaceId);
    if (surface?.root) mounted.push(evaluateDynamic("string", binding, surface));
  });
  const inline = { version: "1.0", createSurface: {
    surfaceId, catalogId: "trips", sendDataModel: true, dataModel: { city: "Kyoto" },
    components: [{ id: "root", component: "Text", text: binding }],
  } };
  expect(validateAgentToRenderer(inline)).toBe(true);
  expect(processor.process(inline)).toBe(true);
  expect(await Promise.all(mounted)).toEqual(["Kyoto"]);
  expect(processor.getSurface(surfaceId)).toMatchObject({ catalogId: "trips", sendDataModel: true });
  expect(processor.process(inline)).toBe(false);
  expect(processor.process(remove)).toBe(true);
  expect(processor.process(remove)).toBe(true);
  expect(onMessage).toHaveBeenCalledOnce();
  expect(processor.process(create)).toBe(true);
  expect(processor.getSurface(surfaceId)?.model.read()).toEqual({});
});

test("invalid surface messages produce addressed validation errors without changing active state", () => {
  const errors: A2UIRendererToAgentMessage[] = [];
  const processor = new A2UIMessageProcessor({ onMessage: message => errors.push(message) });
  for (const message of [
    { ...create, version: "0.9" },
    { ...create, createSurface: { surfaceId, theme: {} } },
    { version: "1.0", updateDataModel: { surfaceId, path: "/x" } },
    update({ component: "Text", id: "root", text: { "@typo": 1 } }),
  ]) expect(processor.process(message)).toBe(false);
  expect(processor.getSurface(surfaceId)).toBeUndefined();
  expect(errors).toHaveLength(4);
  for (const error of errors) {
    expect(validateRendererToAgent(error)).toBe(true);
    expect(error).toMatchObject({ error: { code: "VALIDATION_FAILED", surfaceId } });
  }
});

test("wire data updates preserve pointer semantics and only notify related subscribers", () => {
  const processor = new A2UIMessageProcessor();
  processor.process(create);
  processor.process({ version: "1.0", createSurface: { surfaceId: "other" } });
  const model = processor.getSurface(surfaceId)?.model;
  const city = vi.fn();
  const day = vi.fn();
  model?.subscribe("/trip/a~1b", city);
  model?.subscribe("/trip/day", day);
  const write = (data: object) => processor.process({ version: "1.0", updateDataModel: { surfaceId, ...data } });
  expect(write({ value: { trip: { "a/b": "Kyoto", day: 1 } } })).toBe(true);
  expect(write({ path: "/trip/a~1b" })).toBe(false);
  expect(write({ path: "/trip/a~1b", value: null })).toBe(true);
  expect(model?.read()).toEqual({ trip: { day: 1 } });
  expect(city).toHaveBeenCalledTimes(2);
  expect(day).toHaveBeenCalledOnce();
  expect(processor.getSurface("other")?.model.read()).toEqual({});
  expect(write({ value: null })).toBe(true);
  expect(model?.read()).toEqual({});
});

test("DFS rejects cycles on every child link including detached branches, without committing siblings", () => {
  const errors: A2UIRendererToAgentMessage[] = [];
  const processor = new A2UIMessageProcessor({ onMessage: message => errors.push(message) });
  const a = { id: "a", component: "Card", child: "b" };
  expect(processor.process({ version: "1.0", createSurface: { surfaceId, components: [a, { ...a, id: "b" }] } })).toBe(false);
  expect(processor.getSurface(surfaceId)).toBeUndefined();
  expect(processor.process(create)).toBe(true);
  expect(processor.process(update(a))).toBe(true);
  for (const node of [
    { component: "Row", children: ["a"] }, { component: "List", children: { componentId: "a", path: "/items" } },
    { component: "Card", child: "a" }, { component: "Tabs", tabs: [{ title: "A", child: "a" }] },
    { component: "Modal", trigger: "a", content: "later" }, { component: "Modal", trigger: "later", content: "a" },
  ]) {
    expect(processor.process(update({ component: "Text", id: "root", text: "bad" }, { ...node, id: "b" }))).toBe(false);
    expect(processor.getSurface(surfaceId)?.root).toBeUndefined();
  }
  expect(errors).toHaveLength(7);
  for (const error of errors) {
    expect(validateRendererToAgent(error)).toBe(true);
    expect(error).toMatchObject({ error: { surfaceId, code: "CYCLIC_REFERENCE" } });
  }
  expect(processor.process(update({ component: "Row", id: "root", children: ["b", "a"] },
    { component: "Text", id: "b", text: "shared" }))).toBe(true);
});

test("the default cap permits a 2,000-node stream, including replacements at capacity", () => {
  const processor = new A2UIMessageProcessor();
  processor.process(create);
  const nodes: Component[] = Array.from({ length: 2000 }, (_, i) => ({
    id: i ? "n" + String(i) : "root", component: "Card", child: "n" + String(i + 1),
  }));
  expect(processor.process(update(...nodes))).toBe(true);
  expect(processor.process(update({ id: "n1999", component: "Card", child: "root" }))).toBe(false);
  expect(processor.process(update({ id: "n1999", component: "Text", text: "last" }))).toBe(true);
  expect(processor.process(update({ id: "overflow", component: "Text", text: "extra" }))).toBe(false);
  expect(processor.getSurface(surfaceId)?.size).toBe(2000);
});
