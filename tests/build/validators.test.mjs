import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as validators from "../../src/a2ui/schemas/generated/validators.js";
import { validateAgentToRenderer, validateRendererToAgent } from "../../src/a2ui/schemas/generated/server.js";

const schemas = new URL("../../src/a2ui/schemas/", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("v1_0/basic_catalog.json", schemas), "utf8"));

test("standalone validators and distribution code contain no dynamic code generation", async () => {
  const dist = new URL("../../dist/", import.meta.url);
  const files = [new URL("generated/validators.js", schemas), new URL("generated/server.js", schemas)];
  const outputs = existsSync(dist) ? await readdir(dist, { recursive: true }) : [];
  for (const name of outputs) {
    if (/\.[cm]?js$/.test(name)) files.push(new URL(name, dist));
  }
  for (const file of files) {
    const code = await readFile(file, "utf8");
    assert.doesNotMatch(code, /\beval\b|\bnew\s+Function\b|\bFunction\s*\(/, fileURLToPath(file));
  }
});

test("declarations match the standalone ESM exports", async () => {
  const types = await readFile(new URL("generated/validators.d.ts", schemas), "utf8");
  const names = [...types.matchAll(/export declare const (\w+):/g)].map(match => match[1]);
  assert.deepEqual(names.sort(), Object.keys(validators).sort());
});

function check(validate, valid, invalid) {
  assert.equal(validate(invalid), false);
  assert.ok(validate.errors.length > 0);
  assert.equal(validate(valid), true);
  assert.equal(validate.errors, null);
}

test("message envelopes enforce v1.0 and date-time formats", () => {
  const deletion = { version: "1.0", deleteSurface: { surfaceId: "demo" } };
  for (const validate of [validators.validateAgentToRenderer, validateAgentToRenderer]) {
    check(validate, deletion, { ...deletion, version: "0.9" });
  }
  const action = {
    name: "save", surfaceId: "demo", sourceComponentId: "saveButton",
    timestamp: "2026-12-23T12:00:00Z", context: {},
  };
  for (const validate of [validators.validateRendererToAgent, validateRendererToAgent]) {
    check(validate, { version: "1.0", action },
      { version: "1.0", action: { ...action, timestamp: "yesterday" } });
  }
});

test("capabilities resolve the offline catalog definition and data models require surfaces", () => {
  check(validators.validateAgentCapabilities, { "1.0": {} }, { "0.9": {} });
  const capabilities = { supportedCatalogIds: [catalog.catalogId] };
  check(validators.validateRendererCapabilities,
    { "1.0": { ...capabilities, inlineCatalogs: [catalog] } },
    { "1.0": { ...capabilities, inlineCatalogs: [{}] } });
  check(validators.validateRendererDataModel,
    { version: "1.0", surfaces: { demo: {} } }, { version: "1.0" });
});

test("schema annotation removal preserves description fields and diagnostics", () => {
  const validate = validators.validateAccessibilityAttributes;
  assert.equal(validate({ description: 42 }), false);
  assert.equal(validate.errors[0].instancePath, "/description");
  assert.equal(validate.errors[0].message, "must be string");
  assert.equal(validate({ description: "Play audio" }), true);
});

test("standalone Basic Catalog retains full date, time, date-time and URI formats", () => {
  const date = min => ({ component: "DateTimeInput", value: "", min });
  check(validators.validateBasicComponent, date("2024-02-29"), date("2023-02-29"));
  check(validators.validateBasicComponent, date("12:01:00Z"), date("25:01:00Z"));
  check(validators.validateBasicComponent, date("2026-01-01T12:01:00Z"), date("2026-01-01T12:01:00"));
  const open = url => ({ "@call": "openUrl", args: { url } });
  check(validators.validateBasicFunction, open("https://example.org"), open("not a URI"));
});

test("standalone diagnostics retain enum data referenced inside nested schemas", () => {
  const validate = validators.validateBasicComponent;
  assert.equal(validate({ component: "Text", text: "Hello", variant: "bad" }), false);
  const error = validate.errors.find(e => e.instancePath === "/variant" && e.keyword === "enum");
  assert.deepEqual(error.params.allowedValues, catalog.components.Text.properties.variant.enum);
  assert.equal(error.message, "must be equal to one of the allowed values");
});

test("shared definitions and Basic Catalog references validate real values", () => {
  check(validators.validateComponentId, "saveButton", "invalid id");
  check(validators.validateIndexSystemFunction, { "@call": "@index" }, { "@call": "index" });
  check(validators.validateBasicCatalog, catalog, { ...catalog, catalogId: "custom" });
  check(validators.validateBasicComponent,
    { component: "Text", text: { "@path": "/title" } }, { component: "Text" });
  check(validators.validateBasicFunction,
    { "@call": "email", args: { value: "a@example.org" } }, { "@call": "email", args: {} });
});
