import { expect, test, vi } from "vitest";
import {
  A2UIMessageProcessor, basicCatalogId, CatalogRegistry, defineCatalog, validateRendererCapabilities,
  type CatalogDefinition,
} from "../../../../src/a2ui";
import basic from "../../../../src/a2ui/schemas/v1_0/basic_catalog.json";

const catalogId = "urn:example:travel";
const component = { id: "root", component: "Badge" };
const label = {
  type: "object", returnType: "string", allowedCallers: "rendererOrAgent",
  properties: { "@call": { const: "label" } }, required: ["@call"],
};
const trip = {
  catalogId, schema: { components: { Badge: {} }, functions: { label } },
  components: { Badge: () => "Trip" }, functions: { label: { execute: () => "Kyoto" } },
} satisfies CatalogDefinition;

test("registration notifies only current subscribers and isolates listener failures", () => {
  const registry = new CatalogRegistry();
  const ignored = vi.fn();
  const registered = vi.fn(() => registry.get(catalogId));
  registry.subscribe(basicCatalogId, ignored);
  const off = registry.subscribe(catalogId, ignored);
  off();
  registry.subscribe(catalogId, () => { throw new Error("Failed observer"); });
  registry.subscribe(catalogId, registered);
  expect(() => { registry.register(trip); }).toThrow(AggregateError);
  expect(registered).toHaveReturnedWith(registry.get(catalogId));
  expect(ignored).not.toHaveBeenCalled();
});

test("reports IDs by default and only transmits detached catalog schemas on opt-in", () => {
  const registry = new CatalogRegistry();
  const processor = new A2UIMessageProcessor({ registry });
  expect(processor.getRendererCapabilities()).toEqual({ "1.0": { supportedCatalogIds: [basicCatalogId] } });
  registry.register(defineCatalog(trip));
  const agentCapabilities = { "1.0": { acceptsInlineCatalogs: true } };
  const expected = { "1.0": { supportedCatalogIds: [basicCatalogId, catalogId] } };
  expect(processor.getRendererCapabilities()).toEqual(expected);
  expect(processor.getRendererCapabilities({ agentCapabilities: { "1.0": {} } })).toEqual(expected);
  const caps = processor.getRendererCapabilities({ agentCapabilities });
  expect(validateRendererCapabilities(caps)).toBe(true);
  expect(caps["1.0"].inlineCatalogs).toEqual([{ catalogId, protocolVersion: "1.0", ...trip.schema }]);
  expect(processor.getRendererCapabilities({ includeInlineCatalogs: true })).toEqual(caps);
  expect(new A2UIMessageProcessor({ registry, agentCapabilities }).getRendererCapabilities()).toEqual(caps);
  expect(() => processor.getRendererCapabilities({ agentCapabilities: { "1.0": { acceptsInlineCatalogs: 1 as never } } })).toThrow();
  expect(() => { registry.register(trip); }).toThrow(/duplicate/i);
  registry.register({ catalogId: basicCatalogId, schema: basic, components: {} });
  const complete = processor.getRendererCapabilities({ includeInlineCatalogs: true });
  expect(complete["1.0"].supportedCatalogIds).toEqual(expected["1.0"].supportedCatalogIds);
  expect(complete["1.0"].inlineCatalogs).toContainEqual(basic);
});

test("rejects invalid IDs, schemas, references, handler names and permissions before registration", () => {
  for (const override of [
    { catalogId: "relative" }, { catalogId: "urn:two words" },
    { schema: { catalogId: "urn:other" } }, { schema: { protocolVersion: "0.9" } },
    { schema: { components: { Badge: { $ref: "https://remote.test/schema" } } } },
    { schema: { components: { "bad key": {} } } }, { components: { Other: () => null } },
    { functions: { missing: trip.functions.label } },
    { functions: { label: { allowedCallers: "agentOnly" as const, execute: () => null } } },
  ]) expect(() => defineCatalog({ ...trip, ...override })).toThrow();
});

test("detaches definitions and never resolves inherited names", () => {
  const input = structuredClone(trip.schema);
  const registry = new CatalogRegistry([{ ...trip, schema: input }]);
  input.functions.label.allowedCallers = "agentOnly";
  expect(registry.resolveFunction(catalogId, "label")?.allowedCallers).toBe("rendererOrAgent");
  expect(registry.resolveFunction(catalogId, "constructor")).toBeUndefined();
  expect(registry.resolveComponent(catalogId, "toString")).toBeUndefined();
  expect(registry.resolveComponent("missing", "Badge")).toBeUndefined();
  expect(registry.resolveFunction("missing", "label")).toBeUndefined();
});

test("mixes catalog defaults and overrides on one surface and rejects unknown updates atomically", async () => {
  const other = "urn:example:rail";
  const registry = new CatalogRegistry([trip, {
    catalogId: other, components: { Badge: () => "Train" },
    schema: { components: { Badge: {} }, functions: { label: { ...label, allowedCallers: "rendererOnly" } } },
    functions: { label: { execute: () => "Rail" } },
  }]);
  const onMessage = vi.fn();
  const processor = new A2UIMessageProcessor({ registry, onMessage });
  const surfaceId = "s";
  expect(processor.process({ version: "1.0", createSurface: { surfaceId, catalogId: "urn:unknown" } })).toBe(false);
  expect(processor.process({ version: "1.0", createSurface: { surfaceId, catalogId, components: [
    component, { ...component, id: "rail", "@catalogId": other },
    { id: "text", component: "Text", "@catalogId": basicCatalogId, text: "Schedule" },
  ] } })).toBe(true);
  expect(processor.resolveComponent(surfaceId, "root")?.(component)).toBe("Trip");
  expect(processor.resolveComponent(surfaceId, "rail")?.(component)).toBe("Train");
  expect(processor.resolveComponent(surfaceId, "missing")).toBeUndefined();
  expect(await processor.bind(surfaceId, "string", { "@call": "label" })).toBe("Kyoto");
  expect(await processor.bind(surfaceId, "string", { "@call": "label", catalogId: other })).toBe("Rail");
  const request = (id: string) => processor.process({ version: "1.0", callRendererFunction: {
    functionCallId: id, surfaceId, callFunction: { "@call": "label", catalogId: id },
  } });
  request(catalogId);
  request(other);
  await vi.waitFor(() => { expect(onMessage).toHaveBeenCalledTimes(3); });
  expect(onMessage).toHaveBeenCalledWith({ version: "1.0", rendererFunctionResponse: { functionCallId: catalogId, value: "Kyoto" } });
  expect(onMessage).toHaveBeenCalledWith({ version: "1.0", rendererFunctionResponse: {
    functionCallId: other, error: { code: "INVALID_FUNCTION_CALL", message: "Invalid renderer function call" },
  } });
  const before = processor.getSurface(surfaceId);
  for (const invalid of [{ ...component, component: "Missing" }, { ...component, "@catalogId": "urn:unknown" }]) {
    expect(processor.process({ version: "1.0", updateComponents: { surfaceId, components: [invalid] } })).toBe(false);
    expect(processor.getSurface(surfaceId)).toBe(before);
  }
});
