import { expect, test, vi } from "vitest";
import {
  validateAgentToRenderer, validateBasicCatalog, validateComponentCommon, validateFunctionCall,
  validateFunctionCommon, validateRendererCapabilities, validateRendererToAgent,
} from "../../../../src/a2ui";
import basic from "../../../../src/a2ui/schemas/v1_0/basic_catalog.json";
import common from "../../../../src/a2ui/schemas/v1_0/common_types.json";

const call = { "@call": "計算", args: { "数量": 2 } };
const component = { id: "root", component: "Résumé", _count: call };
const fn = { type: "object", returnType: "number", properties: { "@call": { const: "計算" } }, required: ["@call"] };

function inline(catalog: object) {
  return validateRendererCapabilities({ "1.0": {
    supportedCatalogIds: [], inlineCatalogs: [{ catalogId: "local", ...catalog }],
  } });
}

test("Unicode identifiers work in declarations, component properties and nested calls", () => {
  expect(inline({ components: { Résumé: { properties: { _count: {}, "नमस्ते": {} } } }, functions: { 計算: fn } })).toBe(true);
  expect(validateComponentCommon(component)).toBe(true);
  expect(validateFunctionCall({ "@call": "@index", args: { offset: 0 } })).toBe(true);
  expect(validateFunctionCall({ "@call": "e\u0301", args: { _2: { "free-form key": 0 } } })).toBe(true);
  expect(validateComponentCommon({ ...component, "@weight": 2, "@checks": [] })).toBe(true);
});

test.each(["", "2bad", "a/b~", "a-b", "😀", "trailing\n", "\u0301mark", "@index"])(
  "rejects invalid catalog names and arguments %j", name => {
    expect(inline({ components: { [name]: {} } })).toBe(false);
    expect(inline({ functions: { [name]: fn } })).toBe(false);
    expect(inline({ components: { Item: { properties: { [name]: {} } } } })).toBe(false);
    expect(inline({ functions: { 計算: { ...fn, properties: {
      ...fn.properties, args: { properties: { [name]: {} } },
    } } } })).toBe(false);
    expect(validateComponentCommon({ ...component, component: name })).toBe(false);
    expect(validateComponentCommon({ ...component, [name]: true })).toBe(false);
    expect(validateFunctionCall({ ...call, args: { [name]: 1 } })).toBe(false);
  },
);

test("both message directions report exact invalid names and ignore opaque data", () => {
  const bad = { ...call, args: { "bad/name~": 5 } };
  expect(validateAgentToRenderer({ version: "1.0", createSurface: {
    surfaceId: "trip", components: [{ ...component, label: bad }],
  } })).toBe(false);
  expect(validateAgentToRenderer.errors?.[0]).toMatchObject({
    keyword: "identifier", instancePath: "/createSurface/components/0/label/args/bad~1name~0",
  });
  expect(validateRendererToAgent({ version: "1.0", callAgentFunction: {
    surfaceId: "trip", functionCallId: "call-1", callFunction: { "@call": "bad name" },
  } })).toBe(false);
  expect(validateRendererToAgent.errors?.[0]?.instancePath).toBe("/callAgentFunction/callFunction/@call");
  expect(validateFunctionCommon({ "@call": "@unknown" })).toBe(false);
  expect(validateFunctionCommon({ "@call": "ok", args: null })).toBe(false);
  expect(validateAgentToRenderer({ version: "1.0", updateDataModel: {
    surfaceId: "trip", value: { "bad/name": { $ref: "not a schema" } },
  } })).toBe(true);
});

test("catalog schemas check discriminators, required names, composition and child constraints", () => {
  for (const schema of [
    { properties: { component: { const: "bad type" } } },
    { required: ["bad key"] }, { allowedParents: ["bad type"] }, { allowedChildren: ["bad type"] },
    { allOf: [{ properties: { options: { items: { properties: { "bad key": {} } } } } }] },
  ]) {
    expect(inline({ components: { Card: schema } })).toBe(false);
  }
  expect(inline({ functions: { run: { ...fn, properties: { "@call": { const: "bad name" } } } } })).toBe(false);
  expect(inline({ functions: { 計算: { ...fn, properties: {
    ...fn.properties, args: { properties: { "@call": {} } },
  } } } })).toBe(false);
  expect(inline({ components: { Card: { properties: { "@call": {} } } } })).toBe(false);
  expect(inline({ components: { Card: { properties: {
    properties: { type: "string" }, required: {}, "@accessibility": {}, "@checks": {}, "@weight": {},
  } } } })).toBe(true);
});

test("the Basic Catalog and existing local definitions resolve without network access", () => {
  expect(validateRendererCapabilities({ "1.0": { supportedCatalogIds: [] } })).toBe(true);
  expect(validateBasicCatalog(basic)).toBe(true);
  expect(inline(basic)).toBe(true);
  for (const name of Object.keys(common.$defs)) {
    expect(inline({ components: { Item: { $ref: "common_types.json#/$defs/" + name } } })).toBe(true);
  }
  expect(inline({ components: {
    Item: { properties: { title: { type: "string" } } },
    Title: { $ref: "#/components/Item/properties/title" },
    Button: { $ref: "#/functions/計算" },
  }, functions: { 計算: fn } })).toBe(true);
});

test("rejects nonlocal, dangling and inherited references at any schema depth without fetching", () => {
  const fetch = vi.fn(() => { throw new Error("Unexpected network request"); });
  vi.stubGlobal("fetch", fetch);
  try {
    for (const $ref of [
      "https://example.org/common_types.json#/$defs/Child", "//example.org/schema", "file:///schema",
      "data:application/json,{}", "../common_types.json#/$defs/Child", "common_types.json#/$defs/Missing",
      "common_types.json?redirect#/$defs/Child", "#/catalogId", "#/components/Missing", "#/components/toString",
      "#/components/Item/description", "#/components/Item/../../remote", "#/$defs/Missing", "#/functions/",
    ]) {
      expect(inline({ components: { Item: { description: "name", properties: { value: { allOf: [{ $ref }] } } } } }), $ref).toBe(false);
      expect(validateRendererCapabilities.errors?.[0]).toMatchObject({
        keyword: "localRef", instancePath: "/1.0/inlineCatalogs/0/components/Item/properties/value/allOf/0/$ref",
      });
    }
    const external = { $ref: "https://example.org/schema" };
    expect(validateBasicCatalog({ ...basic, components: { Item: external } })).toBe(false);
    expect(inline({ $defs: { anyComponent: external, anyFunction: {} } })).toBe(false);
    expect(inline({ functions: { 計算: { ...fn, properties: { ...fn.properties, args: external } } } })).toBe(false);
    expect(inline({ components: { Item: { $dynamicRef: external.$ref } } })).toBe(false);
    expect(inline({ components: { Item: { $recursiveRef: false } } })).toBe(false);
    expect(inline({ components: { Item: { patternProperties: { "^x": external } } } })).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
