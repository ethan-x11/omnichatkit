import { expect, test } from "vitest";
import {
  A2UIMessageProcessor, basicCatalogId, CatalogRegistry, defineCatalog, validateAction, validateAgentCapabilities,
  validateAgentToRenderer, validateBasicCatalog, validateCheckRule, validateFunctionCall, validateRendererCapabilities,
  validateRendererDataModel, validateRendererToAgent, type ActionMetadata, type A2UIRendererToAgentMessage,
} from "../../../src/a2ui";
import basic from "../../../src/a2ui/schemas/v1_0/basic_catalog.json";

const surfaceId = "flights";
const catalogId = "urn:airline:departures";
const functionCallId = "quote-1";
const callFunction = { "@call": "quote", catalogId, args: { flight: "OS 87" } };
const request = { surfaceId, functionCallId, callFunction };
const response = { functionCallId, value: null };
const action = {
  name: "book", sourceComponentId: "book", surfaceId, catalogId, timestamp: "2026-12-01T12:00:00.000Z",
  context: { flight: "OS 87" },
};
const components = [{ id: "root", component: "Text", text: "Departure" }];
const error = { surfaceId, code: "INVALID_COMPONENT", message: "Invalid component" };

test.each([
  ["createSurface", { surfaceId, components, dataModel: {} }, { surfaceId, sendDataModel: "true" }],
  ["updateComponents", { surfaceId, components }, { surfaceId, components: { root: components[0] } }],
  ["updateDataModel", { surfaceId, value: null }, { surfaceId, path: "/flight" }],
  ["deleteSurface", { surfaceId }, {}],
  ["callRendererFunction", request, { ...request, callFunction: { "@call": "quote" } }],
  ["agentFunctionResponse", response, { functionCallId }],
] as const)("agent %s accepts v1.0 and rejects malformed or legacy frames", (kind, good, bad) => {
  expect(validateAgentToRenderer({ version: "1.0", [kind]: good })).toBe(true);
  expect(validateAgentToRenderer({ version: "1.0", [kind]: bad })).toBe(false);
  expect(validateAgentToRenderer({ version: "0.9", [kind]: good })).toBe(false);
});

test.each([
  ["action", action, { ...action, context: [] }],
  ["callAgentFunction", request, { ...request, callFunction: { "@call": "@index", catalogId } }],
  ["rendererFunctionResponse", response, { ...response, error: { code: "FAILED", message: "Unavailable" } }],
  ["error", error, { code: "FAILED", message: "Unaddressed" }],
] as const)("renderer %s accepts v1.0 and rejects malformed or legacy frames", (kind, good, bad) => {
  expect(validateRendererToAgent({ version: "1.0", [kind]: good })).toBe(true);
  expect(validateRendererToAgent({ version: "1.0", [kind]: bad })).toBe(false);
  expect(validateRendererToAgent({ version: "0.9", [kind]: good })).toBe(false);
});

test("negotiated inline schemas, catalog overrides and action metadata agree on the wire", async () => {
  const agentCapabilities = { "1.0": { acceptsInlineCatalogs: true } };
  expect(validateAgentCapabilities(agentCapabilities)).toBe(true);
  expect(validateAgentCapabilities({ "1.0": { acceptsInlineCatalogs: "yes" } })).toBe(false);
  expect(validateBasicCatalog(basic)).toBe(true);
  expect(validateBasicCatalog({ ...basic, catalogId })).toBe(false);
  const schema = { components: { Reserve: { properties: { component: { const: "Reserve" } } } } };
  const registry = new CatalogRegistry([defineCatalog({ catalogId, schema, components: { Reserve: () => "Book" } })]);
  const outgoing: [A2UIRendererToAgentMessage, ActionMetadata | undefined][] = [];
  const processor = new A2UIMessageProcessor({
    registry, agentCapabilities, onMessage: (frame, metadata) => { outgoing.push([frame, metadata]); },
  });
  const caps = processor.getRendererCapabilities();
  expect(caps["1.0"].supportedCatalogIds).toEqual([basicCatalogId, catalogId]);
  expect(caps["1.0"].inlineCatalogs).toEqual([{ catalogId, protocolVersion: "1.0", ...schema }]);
  expect(validateRendererCapabilities(caps)).toBe(true);
  expect(validateRendererCapabilities({ "1.0": {
    supportedCatalogIds: [catalogId], inlineCatalogs: [{ catalogId, components: { Reserve: { $ref: "https://other.test/" } } }],
  } })).toBe(false);
  const dataModel = { flight: "OS 87", seat: "12A" };
  const mixed = { version: "1.0", createSurface: { surfaceId, dataModel, sendDataModel: true, components: [
    { id: "root", component: "Card", child: "book" },
    { id: "book", component: "Reserve", "@catalogId": catalogId },
  ] } };
  expect(validateAgentToRenderer(mixed)).toBe(true);
  expect(processor.process(mixed)).toBe(true);
  const event = { event: { name: "book", context: { flight: { "@path": "/flight" } } } };
  expect(validateAction(event)).toBe(true);
  expect(validateAction({ ...event, functionCall: callFunction })).toBe(false);
  expect(validateFunctionCall(callFunction)).toBe(true);
  expect(validateFunctionCall({ "@call": "@unknown" })).toBe(false);
  await processor.dispatchAction(surfaceId, "book", event);
  const [frame, metadata] = outgoing[0] ?? [];
  expect(validateRendererToAgent(frame)).toBe(true);
  if (!frame || !("action" in frame)) throw new Error("Expected action");
  expect(frame.action).toEqual({ ...action, timestamp: frame.action.timestamp });
  expect(metadata?.a2uiRendererCapabilities).toEqual(caps);
  const model = metadata?.a2uiRendererDataModel;
  expect(validateRendererDataModel(model)).toBe(true);
  expect(model).toEqual({ version: "1.0", surfaces: { flights: dataModel } });
  expect(validateRendererDataModel({ ...model, surfaces: { flights: [] } })).toBe(false);
});

test("CheckRule chains resolve the current binding and preserve each failure message", async () => {
  const processor = new A2UIMessageProcessor();
  const value = { "@path": "/flight" };
  const rules = [
    { condition: { "@call": "required", args: { value } }, message: "Enter a flight" },
    { condition: { "@call": "length", args: { value, min: 4 } }, message: "Flight too short" },
  ];
  for (const rule of rules) expect(validateCheckRule(rule)).toBe(true);
  expect(validateCheckRule({ condition: true })).toBe(false);
  expect(processor.process({ version: "1.0", createSurface: { surfaceId, dataModel: { flight: "" }, components: [
    { id: "root", component: "TextField", value, label: "Flight", "@checks": rules },
  ] } })).toBe(true);
  const check = () => Promise.all(rules.map(rule => processor.check(surfaceId, rule)));
  expect(await check()).toMatchObject([{ valid: false, message: "Enter a flight" }, { valid: false, message: "Flight too short" }]);
  processor.getSurface(surfaceId)?.model.update({ path: "/flight", value: "OS" });
  expect(await check()).toMatchObject([{ valid: true }, { valid: false }]);
  processor.getSurface(surfaceId)?.model.update({ path: "/flight", value: "OS 87" });
  expect(await check()).toEqual([{ valid: true }, { valid: true }]);
});

test("FlightCard macro wire fixtures contain only flat expanded primitives across turns", () => {
  const processor = new A2UIMessageProcessor();
  const title = { id: "title", component: "Text", text: "OS 87" };
  const createSurface = { surfaceId, catalogId: basicCatalogId, components: [
    { id: "root", component: "Card", child: "info" },
    { id: "info", component: "Column", children: ["title", "gate"] },
    title, { id: "gate", component: "Text", text: "Gate A1" },
  ] };
  const updateComponents = { surfaceId, components: [{ id: "gate", component: "Text", text: "Gate B2" }] };
  for (const frame of [{ version: "1.0", createSurface }, { version: "1.0", updateComponents }]) {
    expect(validateAgentToRenderer(frame)).toBe(true);
    expect(processor.process(frame)).toBe(true);
  }
  const surface = processor.getSurface(surfaceId);
  expect(surface?.size).toBe(4);
  expect(surface?.getComponent("title")).toEqual(title);
  expect(surface?.getComponent("gate")).toEqual(updateComponents.components[0]);
  expect(processor.process({ version: "1.0", updateComponents: {
    surfaceId, components: [{ id: "root", component: "FlightCard", flight: "OS 87" }],
  } })).toBe(false);
  expect(processor.getSurface(surfaceId)).toBe(surface);
});
