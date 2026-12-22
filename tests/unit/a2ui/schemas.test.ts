import Ajv2020 from "ajv/dist/2020";
import { expect, test } from "vitest";
import agentCapabilities from "../../../src/a2ui/schemas/v1_0/agent_capabilities.json";
import agentMessages from "../../../src/a2ui/schemas/v1_0/agent_to_renderer.json";
import catalog from "../../../src/a2ui/schemas/v1_0/basic_catalog.json";
import common from "../../../src/a2ui/schemas/v1_0/common_types.json";
import definition from "../../../src/a2ui/schemas/v1_0/dependencies/catalog_definition.json";
import rendererCapabilities from "../../../src/a2ui/schemas/v1_0/renderer_capabilities.json";
import dataModel from "../../../src/a2ui/schemas/v1_0/renderer_data_model.json";
import rendererMessages from "../../../src/a2ui/schemas/v1_0/renderer_to_agent.json";

const base = "https://a2ui.org/specification/v1_0/";
const catalogId = base + "catalogs/basic/catalog.json";
const documents = {
  agent_capabilities: agentCapabilities,
  agent_to_renderer: agentMessages,
  common_types: common,
  catalog_definition: definition,
  renderer_capabilities: rendererCapabilities,
  renderer_data_model: dataModel,
  renderer_to_agent: rendererMessages,
  "catalogs/basic/catalog": catalog,
};

test("the vendored documents retain their draft and canonical identifiers", () => {
  const ajv = new Ajv2020();
  for (const [name, schema] of Object.entries(documents)) {
    expect(schema.$id).toBe(base + name + ".json");
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    expect(ajv.validateSchema(schema), name).toBe(true);
  }
});

test("the v1.0 envelopes include both directions of function calls", () => {
  expect(agentMessages.oneOf).toHaveLength(6);
  expect(rendererMessages.oneOf).toHaveLength(4);
  expect(agentMessages.$defs.CallRendererFunctionMessage.properties.version.const).toBe("1.0");
  expect(rendererMessages.properties).toHaveProperty("callAgentFunction");
  expect(rendererMessages.properties.version.const).toBe("1.0");
  expect(dataModel.properties.version.const).toBe("1.0");
  expect(agentCapabilities.required).toContain("1.0");
});

test("the Basic Catalog and shared system function cover the v1.0 surface", () => {
  expect(catalog.protocolVersion).toBe("1.0");
  expect(catalog.catalogId).toBe(catalogId);
  expect(Object.keys(catalog.components)).toHaveLength(18);
  expect(Object.keys(catalog.functions)).toHaveLength(14);
  expect(common.$defs.IndexSystemFunction.properties["@call"].const).toBe("@index");
});

test("renderer capabilities resolve the inline catalog definition offline", () => {
  // Upstream uses object keywords without an explicit type in a nested "contains".
  const ajv = new Ajv2020({ schemas: [common, definition], strictTypes: false });
  const capabilities = { supportedCatalogIds: [catalogId], inlineCatalogs: [catalog] };
  expect(ajv.validate(rendererCapabilities, { "1.0": capabilities })).toBe(true);
  expect(ajv.validate(rendererCapabilities, {
    "1.0": { ...capabilities, inlineCatalogs: [{}] },
  })).toBe(false);
});
