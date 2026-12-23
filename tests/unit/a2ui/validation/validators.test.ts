import { expect, expectTypeOf, test } from "vitest";
import * as api from "../../../../src/a2ui";
import * as generated from "../../../../src/a2ui/schemas/generated/validators";
import catalog from "../../../../src/a2ui/schemas/v1_0/basic_catalog.json";

const version = "1.0";
const surfaceId = "trip";
const binding = { "@path": "/title" };
const call = { "@call": "required", args: { value: binding } };
const rule = { condition: call };
const text = { id: "root", component: "Text", text: binding };
const response = { functionCallId: "id", value: null };
const action = { name: "save", surfaceId, sourceComponentId: "root", timestamp: "2026-12-23T12:00:00Z", context: {} };

const samples = {
  validateAgentToRenderer: { version, createSurface: { surfaceId } },
  validateRendererToAgent: { version, action },
  validateAgentCapabilities: { "1.0": { acceptsInlineCatalogs: true } },
  validateRendererCapabilities: { "1.0": { supportedCatalogIds: [catalog.catalogId], inlineCatalogs: [catalog] } },
  validateRendererDataModel: { version, surfaces: { trip: {} } },
  validateComponentId: "_root",
  validateCallId: "call-1",
  validateAccessibilityAttributes: { label: binding, live: "polite" },
  validateExtensions: { extra: null },
  validateComponentCommon: text,
  validateChild: "root",
  validateChildList: { componentId: "root", path: "/items" },
  validateDataBinding: binding,
  validateDynamicValue: [binding, false, null, call],
  validateDynamicString: binding,
  validateDynamicNumber: 0,
  validateDynamicBoolean: false,
  validateDynamicStringList: ["item"],
  validateFunctionCommon: call,
  validateIndexSystemFunction: { "@call": "@index", args: { offset: 1 } },
  validateFunctionCall: call,
  validateCheckRule: rule,
  validateCheckable: { "@checks": [rule] },
  validateAction: { event: { name: "save", context: { value: binding } } },
  validateSurface: { component: "Surface", child: "root" },
  validateFunctionResponse: response,
  validateBasicCatalog: catalog,
  validateBasicComponent: text,
  validateBasicFunction: call,
} satisfies Record<keyof typeof generated, unknown>;

test("every standalone schema has a public guard with independent, resettable diagnostics", () => {
  expect(Object.keys(samples).sort()).toEqual(Object.keys(generated).sort());
  for (const name of Object.keys(samples) as (keyof typeof samples)[]) {
    const validate = api[name];
    expect(validate(null), name).toBe(false);
    const issues = validate.errors;
    expect(issues, name).toEqual(generated[name].errors);
    expect(validate(samples[name]), name).toBe(true);
    expect(validate.errors).toBeNull();
    expect(issues?.length).toBeGreaterThan(0);
  }
});

test("both message unions narrow unknown input by payload", () => {
  const input: unknown = { version, updateDataModel: { surfaceId, value: null } };
  if (!api.validateAgentToRenderer(input) || !("updateDataModel" in input)) throw new Error("Invalid update");
  expectTypeOf(input.version).toEqualTypeOf<"1.0">();
  expectTypeOf(input.updateDataModel.value).toEqualTypeOf<api.A2UIValue>();
  const output: unknown = { version, action };
  if (!api.validateRendererToAgent(output) || !("action" in output)) throw new Error("Invalid action");
  expectTypeOf(output.action.timestamp).toEqualTypeOf<string>();
});

test("accepts each message variant and rejects legacy versions, theme and absent values", () => {
  for (const payload of [
    { createSurface: { surfaceId, components: [text] } }, { updateComponents: { surfaceId, components: [text] } },
    { updateDataModel: { surfaceId, value: 0 } }, { deleteSurface: { surfaceId } },
    { callRendererFunction: { functionCallId: "id", callFunction: { ...call, catalogId: "tools" } } },
    { agentFunctionResponse: response },
  ]) {
    expect(api.validateAgentToRenderer({ version, ...payload })).toBe(true);
    expect(api.validateAgentToRenderer({ version: "0.9", ...payload })).toBe(false);
  }
  for (const payload of [
    { action }, { callAgentFunction: { surfaceId, functionCallId: "id", callFunction: call } },
    { rendererFunctionResponse: response }, { error: { code: "FAILED", message: "Oops", surfaceId } },
  ]) {
    expect(api.validateRendererToAgent({ version, ...payload })).toBe(true);
    expect(api.validateRendererToAgent({ version: "1.1", ...payload })).toBe(false);
  }
  expect(api.validateAgentToRenderer({ version, createSurface: { surfaceId, theme: {} } })).toBe(false);
  expect(api.validateAgentToRenderer({ version, updateDataModel: { surfaceId } })).toBe(false);
  expect(api.validateAgentToRenderer.errors).toContainEqual(expect.objectContaining({
    instancePath: "/updateDataModel", keyword: "required", params: { missingProperty: "value" },
  }));
  for (const value of [false, "", null, { "@opaque": true }]) {
    expect(api.validateAgentToRenderer({ version, updateDataModel: { surfaceId, value } })).toBe(true);
  }
});

test.each(["checks", "accessibility", "weight"])("rejects duplicate %s even with falsy values", key => {
  const item = { ...text, [key]: false, ["@" + key]: key === "checks" ? [] : {} };
  expect(api.validateComponentCommon(item)).toBe(false);
  expect(api.validateBasicComponent(item)).toBe(false);
  for (const name of ["createSurface", "updateComponents"]) {
    expect(api.validateAgentToRenderer({ version, [name]: { surfaceId, components: [text, item] } })).toBe(false);
    expect(api.validateAgentToRenderer.errors?.[0]).toMatchObject({
      keyword: "duplicateMixin", instancePath: "/" + name + "/components/1/@" + key,
    });
  }
});

test("keeps catalog mixins and escaped names intact and checks nested expressions", () => {
  const item = {
    ...text, "@catalogId": "custom", "@weight": 1, "@checks": [rule], "@accessibility": { label: binding },
    "@metadata": { extensions: { custom: { "@opaque": true } } }, data: [{ "@@path": true }],
  };
  expect(api.validateComponentCommon(item)).toBe(true);
  expect(item.data).toEqual([{ "@@path": true }]);
  expect(api.validateComponentCommon({ ...text, weight: 1 })).toBe(true);
  expect(api.validateComponentCommon({ ...text, "@checks": false })).toBe(false);
  expect(api.validateComponentCommon({ ...text, "@typo": true })).toBe(false);
  expect(api.validateFunctionCommon({ ...call, "@extra": 1 })).toBe(false);
  expect(api.validateDynamicValue({ "a/b~": [0, { "@": true }] })).toBe(false);
  expect(api.validateDynamicValue.errors?.[0]?.instancePath).toBe("/a~1b~0/1/@");
  for (const invalid of [{ "@path": 1 }, { "@call": "@other" }, { "@weight": 1 }, { "@path": "/", extra: 1 }]) {
    const callFunction = { ...call, args: { value: [invalid] } };
    expect(api.validateBasicFunction(callFunction)).toBe(false);
    expect(api.validateRendererToAgent({ version, callAgentFunction: { surfaceId, functionCallId: "id", callFunction } })).toBe(false);
    expect(api.validateAgentToRenderer({
      version, callRendererFunction: { functionCallId: "id", callFunction: { ...callFunction, catalogId: "tools" } },
    })).toBe(false);
  }
});

test("rejects non-JSON data in unconstrained slots, allowing shared objects", () => {
  const cyclic: unknown[] = [];
  cyclic.push(cyclic);
  for (const value of [undefined, Infinity, NaN, 1n, new Date(0), cyclic]) {
    expect(api.validateAgentToRenderer({ version, updateDataModel: { surfaceId, value } })).toBe(false);
    expect(api.validateAgentToRenderer.errors?.[0]?.keyword).toBe("json");
  }
  expect(api.validateDynamicValue([binding, binding, Object.create(null)])).toBe(true);
});
