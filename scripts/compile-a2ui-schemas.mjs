import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import addFormats from "ajv-formats";
import { build, normalizePath } from "vite";

const schemas = new URL("../src/a2ui/schemas/", import.meta.url);
const output = new URL("generated/", schemas);

async function readSchema(name, reviver) {
  const file = new URL(`v1_0/${name}.json`, schemas);
  return JSON.parse(await readFile(file, "utf8"), (key, value) => {
    // Ajv embeds schema objects in the standalone code. Omit prose only,
    // preserving property schemas named "description" and all error messages.
    if (typeof value === "string" && ["description", "title", "$comment", "instructions"].includes(key)) {
      return undefined;
    }
    return reviver ? reviver(key, value) : value;
  });
}

const ajv = new Ajv2020({
  code: { source: true, esm: true },
  inlineRefs: false,
  // Upstream applies object keywords without an explicit type in nested subschemas.
  strictTypes: false,
  // Catalog annotations do not constrain JSON Schema validation. Keep the full
  // oneOf checks since several component discriminators live inside allOf.
  keywords: [
    "protocolVersion", "catalogId", "instructions", "components", "functions",
    "allowedParents", "discriminator", "returnType", "requiresUserActivation",
    "rendererOnly", "x-a2ui-url-context",
  ],
});
const formats = ["date", "time", "date-time", "uri"];
const formatsPath = normalizePath(fileURLToPath(import.meta.resolve("ajv-formats/dist/formats.js")));
addFormats(ajv, formats);

const common = await readSchema("common_types");
const definition = await readSchema("dependencies/catalog_definition");
const catalog = await readSchema("basic_catalog", (key, value) => {
  // The catalog's nested $id would otherwise resolve this beside catalog.json.
  if (key === "$ref" && value.startsWith("common_types.json#")) {
    return value.replace("common_types.json", common.$id);
  }
  return value;
});
ajv.addSchema([common, definition, catalog]);

const validators = {};
for (const [name, file] of Object.entries({
  validateAgentToRenderer: "agent_to_renderer",
  validateRendererToAgent: "renderer_to_agent",
  validateAgentCapabilities: "agent_capabilities",
  validateRendererCapabilities: "renderer_capabilities",
  validateRendererDataModel: "renderer_data_model",
})) {
  const schema = await readSchema(file);
  ajv.addSchema(schema);
  validators[name] = schema.$id;
}

// Neither shared definitions nor the catalog document constrain values at the root.
for (const name of Object.keys(common.$defs)) {
  validators[`validate${name}`] = `${common.$id}#/$defs/${name}`;
}
ajv.addSchema({
  $ref: definition.$id,
  type: "object",
  properties: {
    catalogId: { const: catalog.catalogId },
    protocolVersion: { const: catalog.protocolVersion },
  },
  required: ["catalogId", "protocolVersion"],
}, "basicCatalog");
validators.validateBasicCatalog = "basicCatalog";
validators.validateBasicComponent = `${catalog.$id}#/$defs/anyComponent`;
validators.validateBasicFunction = `${catalog.$id}#/$defs/anyFunction`;

// Ajv still emits CommonJS references to format and equality helpers in ESM mode.
// Bundle those helpers now so the browser needs no Ajv installation or loader.
const source = standaloneCode(ajv, validators);
const entry = normalizePath(fileURLToPath(new URL("validators.js", output)));
const result = await build({
  configFile: false,
  publicDir: false,
  logLevel: "warn",
  plugins: [{
    name: "a2ui-standalone",
    resolveId: id => id === entry ? id : null,
    async load(id) {
      if (id === entry) return source;
      if (id !== formatsPath) return null;
      // The CommonJS export groups every format into one object, preventing
      // tree shaking. Keep the upstream definitions registered with Ajv.
      const code = await readFile(id, "utf8");
      const { body } = this.parse(code);
      const definitions = body.find(node =>
        node.type === "ExpressionStatement" && node.expression.type === "AssignmentExpression" &&
        node.expression.left.property?.name === "fullFormats" && node.expression.right.type === "ObjectExpression"
      )?.expression.right;
      const used = definitions?.properties.filter(p => formats.includes(p.key.name ?? p.key.value));
      if (used?.length !== formats.length) throw new Error("Missing standalone Ajv format definitions");
      const declarations = body.filter(node => node.type === "FunctionDeclaration" || node.type === "VariableDeclaration");
      const slice = node => code.slice(node.start, node.end);
      return "export const fullFormats = {" + used.map(slice).join(",") + "};\n" + declarations.map(slice).join("\n");
    },
  }],
  build: {
    target: "es2022",
    write: false,
    minify: true,
    rolldownOptions: {
      input: entry,
      preserveEntrySignatures: "strict",
      output: { format: "es" },
    },
  },
});
const [chunk] = result.output;
if (result.output.length !== 1 || chunk.type !== "chunk" || chunk.imports.length || chunk.dynamicImports.length) {
  throw new Error("Expected one self-contained A2UI validator module");
}

const declarations = `export interface ValidationError {
  keyword: string;
  instancePath: string;
  schemaPath: string;
  params: Record<string, unknown>;
  message?: string;
}

export interface Validator {
  (value: unknown): boolean;
  errors?: ValidationError[] | null;
}

` + Object.keys(validators).map(name => `export declare const ${name}: Validator;\n`).join("");

async function emit(name, contents) {
  const temp = new URL(`.${name}.${randomUUID()}.tmp`, output);
  try {
    await writeFile(temp, contents, { flag: "wx", flush: true });
    await rename(temp, new URL(name, output));
  } finally {
    await rm(temp, { force: true });
  }
}

await mkdir(output, { recursive: true });
await emit("validators.d.ts", declarations);
await emit("validators.js", chunk.code);
console.log(`Generated ${chunk.exports.length} standalone A2UI validators and declarations.`);
