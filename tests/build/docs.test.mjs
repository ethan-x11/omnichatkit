import assert from "node:assert/strict";
import { glob, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import {
  A2UIMessageProcessor, CatalogRegistry, defineCatalog, validateAgentToRenderer, validateRendererToAgent,
} from "omnichatkit/a2ui";
import { basicCatalog } from "omnichatkit/a2ui/catalog-basic";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { anchor, envelopes, exampleName, readDocument } from "../../scripts/docs-examples.mjs";

const root = new URL("../../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");
const pkg = JSON.parse(await read("package.json"));
const schema = JSON.parse(await read("src/a2ui/schemas/v1_0/basic_catalog.json"));
const guidePaths = [];
for await (const file of glob("docs/guides/*.md", { cwd: root })) guidePaths.push(file.replaceAll("\\", "/"));
guidePaths.sort();
const sources = Object.fromEntries(await Promise.all(
  ["README.md", "docs/README.md", ...guidePaths].map(async path => [path, await read(path)]),
));
const documents = Object.fromEntries(Object.entries(sources).map(([path, text]) => [path, readDocument(text)]));
const guide = guidePaths.flatMap(path => documents[path]);
const examples = Object.entries(documents).flatMap(([path, sections]) =>
  sections.flatMap(section => section.examples.map(example => ({ ...example, path, section }))));

function find(title) {
  const matches = guide.filter(section => section.title === title);
  assert.equal(matches.length, 1, "Expected one section named " + title);
  return matches[0];
}

/** Map each name in a table's first column to the rest of its row. */
function fields(text) {
  const rows = new Map();
  for (const line of text.split("\n")) {
    const [name, ...cells] = line.split(/(?<!\\)\|/u).slice(1, -1).map(cell => cell.trim().replaceAll("\\|", "|"));
    for (const [, key] of name?.matchAll(/`([^`]+)`/gu) ?? []) rows.set(key, cells);
  }
  return rows;
}

const words = text => new Set(text.match(/[\w@]+/gu));

const entries = Object.entries(pkg.exports).filter(([, target]) => target.import);
const compilerOptions = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"], jsx: ts.JsxEmit.ReactJSX,
  types: ["node"], strict: true, noUncheckedIndexedAccess: true, skipLibCheck: true, noEmit: true,
};
const base = fileURLToPath(root).replaceAll("\\", "/");
const inputs = new Map(examples.filter(({ lang }) => lang === "ts" || lang === "tsx").map((example, index) =>
  [`${base}docs/example-${String(index)}.${example.lang}`, example]));
const compiler = ts.createCompilerHost(compilerOptions);
const { fileExists, readFile: readSource } = compiler;
compiler.getCurrentDirectory = () => base;
compiler.fileExists = path => inputs.has(path) || fileExists(path);
// An example without exports is still its own module.
compiler.readFile = path => inputs.has(path) ? inputs.get(path).code + "\nexport {};\n" : readSource(path);
compiler.getSourceFile = (path, options) => {
  const text = compiler.readFile(path);
  return text === undefined ? undefined : ts.createSourceFile(path, text, options);
};
const program = ts.createProgram([...inputs.keys(), ...entries.map(([, { types }]) => base + types.import.slice(2))], compilerOptions, compiler);
const checker = program.getTypeChecker();

/** Public exports of one entry, resolved to their declarations. */
function publicApi(entry) {
  const file = program.getSourceFile(base + pkg.exports[entry].types.import.slice(2));
  return checker.getExportsOfModule(checker.getSymbolAtLocation(file)).filter(symbol => symbol.name !== "__entry").map(symbol => ({
    name: symbol.name,
    target: symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol,
  }));
}

/** Return each member of a union of prop types, or undefined when the value is not a component. */
function componentProps({ name, target }) {
  if (!/^[A-Z]/u.test(name) || !(target.flags & ts.SymbolFlags.Value)) return undefined;
  const type = checker.getTypeOfSymbol(target);
  const isClass = !!checker.getPropertyOfType(checker.getDeclaredTypeOfSymbol(target), "componentDidCatch");
  const [signature] = checker.getSignaturesOfType(type, isClass ? ts.SignatureKind.Construct : ts.SignatureKind.Call);
  if (!signature || (!isClass && !/Element/u.test(checker.typeToString(signature.getReturnType())))) return undefined;
  const [parameter] = signature.getParameters();
  if (!parameter) return [];
  const props = checker.getNonNullableType(checker.getTypeOfSymbol(parameter));
  return props.isUnion() ? props.types : [props];
}

const declaredHere = symbol => symbol.declarations?.some(node => node.getSourceFile().fileName.startsWith(base + "dist/"));

test("links and the table of contents reach every section", () => {
  const anchors = Object.fromEntries(Object.entries(documents).map(([path, sections]) => {
    const names = sections.map(section => anchor(section.title));
    assert.deepEqual(names.filter((name, index) => names.indexOf(name) !== index), [], "Repeated headings in " + path);
    return [path, new Set(names)];
  }));
  for (const [path, sections] of Object.entries(documents)) {
    for (const [, target] of sections.map(section => section.text).join("\n").matchAll(/\]\(([^)]+)\)/gu)) {
      const { origin, pathname, hash } = new URL(target, "https://docs.invalid/" + path);
      if (origin !== "https://docs.invalid") continue;
      const file = pathname.slice(1);
      if (!hash) assert.ok(file in documents || compiler.fileExists(base + file), `${path} links to missing ${target}`);
      else assert.ok(anchors[file]?.has(hash.slice(1)), `${path} links to missing ${target}`);
    }
  }
  for (const path of guidePaths) {
    const sections = documents[path];
    const toc = sections.filter(section => section.title === "Contents");
    assert.equal(toc.length, 1, "Expected one Contents section in " + path);
    const contents = toc[0].text;
    for (const { title, level } of sections) {
      if (level > 1 && level < 4 && title !== "Contents" && title !== "Related guides") {
        assert.ok(contents.includes(`(#${anchor(title)})`), `${path} Contents omits ${title}`);
      }
    }
  }
});

test("docs/guides replaces the monolithic guide and indexes every guide", () => {
  assert.equal(compiler.fileExists(base + "docs/guides.md"), false, "Remove legacy docs/guides.md");
  assert.equal(guidePaths.length, 15, "Expected 15 modular guides under docs/guides/");
  for (const [index, path] of guidePaths.entries()) {
    const prefix = String(index + 1).padStart(2, "0") + "-";
    assert.ok(path.startsWith("docs/guides/" + prefix), `Expected numbered guide prefix ${prefix} for ${path}`);
    const relative = path.slice("docs/".length);
    assert.ok(sources["README.md"].includes(`](${path})`) || sources["README.md"].includes(`](${path}#`),
      "README.md does not link to " + path);
    assert.ok(sources["docs/README.md"].includes(`](${relative})`) || sources["docs/README.md"].includes(`](${relative}#`),
      "docs/README.md does not link to " + relative);
  }
});

test("every TypeScript example compiles against the built package", () => {
  const problems = [...inputs].flatMap(([path, example]) => ts.getPreEmitDiagnostics(program, program.getSourceFile(path)).map(item => {
    const { line } = item.file.getLineAndCharacterOfPosition(item.start);
    return `${example.path}:${String(example.line + line + 1)} ${ts.flattenDiagnosticMessageText(item.messageText, "\n")}`;
  }));
  assert.deepEqual(problems, []);
  const names = guide.flatMap(section => section.examples).flatMap(example => exampleName(example) ?? []);
  assert.ok(names.length > 70);
  assert.deepEqual(names.filter((name, index) => names.indexOf(name) !== index), [], "Each rendered example needs its own name");
});

test("every A2UI example is valid and complete", async () => {
  // The guide's custom catalogs render through their own TSX examples. Only their component/function names matter here.
  const custom = defineCatalog({
    catalogId: "https://example.com/catalogs/seats",
    schema: {
      components: { SeatPicker: { type: "object" } },
      functions: {
        selectedCount: {
          type: "object",
          properties: { "@call": { const: "selectedCount" }, args: { type: "object" } },
          required: ["@call"],
          returnType: "number",
          allowedCallers: "rendererOrAgent",
        },
      },
    },
    components: { SeatPicker: () => null },
    functions: { selectedCount: { allowedCallers: "rendererOrAgent", execute: () => 1 } },
  });
  const lifecycleReplies = [];
  const lifecycleProcessor = new A2UIMessageProcessor({
    registry: new CatalogRegistry([basicCatalog, custom]),
    onMessage: message => { lifecycleReplies.push(message); },
  });
  let inboundCount = 0;
  let outboundCount = 0;
  for (const { code, path, line } of examples.filter(({ lang }) => lang === "json")) {
    for (const message of envelopes(JSON.parse(code))) {
      const place = `${path}:${String(line)}`;
      if (validateRendererToAgent(message)) {
        outboundCount++;
        continue;
      }
      assert.ok(validateAgentToRenderer(message), place + " " + JSON.stringify(validateAgentToRenderer.errors));
      inboundCount++;
      if ("createSurface" in message && Array.isArray(message.createSurface.components)) {
        const missing = [];
        const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog, custom]),
          onWarning: (_surface, id) => { missing.push(id); } });
        const { surfaceId, components } = message.createSurface;
        assert.ok(processor.process(message), place);
        assert.ok(processor.getSurface(surfaceId).root, place + " has no root");
        assert.deepEqual(missing, [], place + " refers to missing components");
        for (const { id } of components) assert.ok(processor.resolveComponent(surfaceId, id), `${place} cannot render ${id}`);
        processor.dispose();
        if (surfaceId === "itinerary-card") assert.ok(lifecycleProcessor.process(message), place);
      } else if ("agentFunctionResponse" in message) {
        // Inbound response to an outbound callAgentFunction example; schema validity is already verified above.
        continue;
      } else {
        assert.ok(lifecycleProcessor.process(message), place + " failed in lifecycle processor");
        if ("createSurface" in message) {
          assert.equal(lifecycleProcessor.getSurface(message.createSurface.surfaceId)?.root, undefined, place + " blank surface should start without root");
        }
      }
    }
  }
  await new Promise(resolve => { globalThis.setTimeout(resolve, 0); });
  assert.ok(inboundCount > 25);
  assert.ok(outboundCount >= 4);
  assert.equal(lifecycleProcessor.getSurface("itinerary-card")?.model.read("/passenger/promoCode"), undefined);
  assert.equal(lifecycleProcessor.getSurface("itinerary-card")?.model.read("/passenger/seat"), "12A");
  assert.equal(lifecycleProcessor.getSurface("live-booking"), undefined);
  assert.ok(lifecycleReplies.some(reply => reply.rendererFunctionResponse?.functionCallId === "call-seat-1" && reply.rendererFunctionResponse.value === 1));
  lifecycleProcessor.dispose();
});

test("the quickstart endpoint completes a run through the AG-UI adapter", async () => {
  const { code } = examples.find(({ path, code }) => path === "README.md" && code.includes("export async function POST"));
  const module = "data:text/javascript," + encodeURIComponent(ts.transpile(code, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }));
  const { POST } = await import(module);
  const adapter = createAGUIAdapter({ url: "https://app.example/api/chat", fetch: (url, init) => POST(new globalThis.Request(url, init)) });
  const events = [];
  for await (const event of adapter.send({ threadId: "trip", runId: "first", messages: [{ id: "a", role: "user", content: "Hi" }] })) {
    events.push(event);
  }
  assert.deepEqual(events.map(({ type }) => type), ["run-started", "text-delta", "text-delta", "run-finished"]);
  assert.equal(events.flatMap(event => event.delta ?? []).join(""), "The next train leaves from **platform 6**.");
});

test("the guide names every public function, class and constant", () => {
  const inline = words(guide.map(section => section.title + (section.text.match(/`[^`]+`/gu) ?? []).join(" ")).join(" "));
  const missing = entries.flatMap(([entry]) => publicApi(entry)
    .filter(({ name, target }) => target.flags & ts.SymbolFlags.Value && !inline.has(name))
    .map(({ name }) => pkg.name + entry.slice(1) + " " + name));
  assert.deepEqual(missing, []);
});

test("every component section matches the props in the published types", () => {
  const problems = [];
  let count = 0;
  for (const entry of [".", "./ui", "./motion"]) {
    for (const item of publicApi(entry)) {
      const variants = componentProps(item);
      if (!variants) continue;
      count++;
      const { name } = item;
      const { text, examples: code } = find(name);
      if (!code.some(example => example.lang === "tsx" && example.code.includes("<" + name))) problems.push(name + " has no example");
      // Providers and the fallback boundary render nothing of their own to style.
      if (!/(?<!-)\boc-|data-omnichat-root/u.test(text) && !/Provider$|^ToolCallErrorBoundary$/u.test(name)) problems.push(name + " has no style hook");
      const documented = fields(text.split("| `config` field")[0]);
      const actual = new Map();
      for (const variant of variants) {
        for (const prop of checker.getPropertiesOfType(variant)) {
          const known = actual.get(prop.name) ?? { own: false, required: 0 };
          known.own ||= !!declaredHere(prop);
          known.required += prop.flags & ts.SymbolFlags.Optional ? 0 : 1;
          actual.set(prop.name, known);
        }
      }
      for (const [prop, { own, required }] of actual) {
        const [, initial] = documented.get(prop) ?? [];
        if (initial === undefined) {
          if (own) problems.push(`${name} does not document ${prop}`);
          continue;
        }
        // A prop that only some modes require shows either the condition or the default that applies without it.
        const matches = required > 0 && required < variants.length
          ? /^(?:Required (?:in|with|except)|Required, |`)/u.test(initial) : initial.startsWith("Required") === required > 0;
        if (!matches) problems.push(`${name}.${prop} is required in ${String(required)} of ${String(variants.length)} variants, not "${initial}"`);
      }
      for (const prop of documented.keys()) if (!actual.has(prop)) problems.push(`${name} has no prop ${prop}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.equal(count, 51);
});

test("option tables match their published types", () => {
  for (const [entry, type, title] of [
    [".", "OmniChatConfig", "OmniChatProvider"], [".", "OmniChatSlotComponents", "Replace parts of the chat"],
    [".", "OmniChatMiddleware", "Observe and change requests"], [".", "ToolActionDefinition", "useToolAction"],
    ["./server", "OmniChatServerOptions", "Server configuration"], ["./adapters/ag-ui", "AGUIAdapterOptions", "AG-UI"],
    ["./adapters/a2a", "A2AAdapterOptions", "A2A"], ["./adapters/mcp", "MCPAdapterOptions", "MCP"],
    ["./adapters/classic", "ClassicAdapterOptions", "Classic"], ["./a2ui", "ProcessorOptions", "A2UI engine"],
    ["./core", "ApiSessionAdapterOptions", "Core"],
  ]) {
    const { target } = publicApi(entry).find(({ name }) => name === type);
    const text = find(title).text + (entry.startsWith("./adapters") ? find("Adapters").text : "");
    const names = words(text);
    const missing = checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(target)).map(({ name }) => name).filter(name => !names.has(name));
    assert.deepEqual(missing, [], type);
  }
  const classes = publicApi(".").find(({ name }) => name === "OmniChatClassNames").target;
  const slots = words(find("Replace parts of the chat").text);
  const names = checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(classes)).map(({ name }) => name);
  assert.deepEqual(names.filter(name => !slots.has(name) && !slots.has(name[0].toUpperCase() + name.slice(1))), []);
});

test("every Basic Catalog component and function matches the v1.0 schema", () => {
  const properties = definition => Object.assign({}, ...(definition.allOf ?? [definition]).map(part => part.properties));
  const required = definition => (definition.allOf ?? [definition]).flatMap(part => part.required ?? []);
  const common = fields(find("Common fields").text);
  assert.ok(common.has("weight") && common.has("@checks") && common.has("@accessibility"));
  assert.equal(Object.keys(schema.components).length, 18);
  for (const [name, definition] of Object.entries(schema.components)) {
    const { text, examples: code } = find(name + " (A2UI)");
    const documented = fields(text);
    const expected = properties(definition);
    // Common fields describes these two once for every component.
    delete expected.component;
    delete expected.weight;
    assert.deepEqual([...documented.keys()].sort(), Object.keys(expected).sort(), name);
    for (const [field, rule] of Object.entries(expected)) {
      const [type, initial] = documented.get(field);
      assert.equal(initial === "Required", required(definition).includes(field), `${name}.${field} required`);
      if (rule.default !== undefined) assert.equal(initial, "`" + JSON.stringify(rule.default) + "`", `${name}.${field} default`);
      for (const value of rule.enum ?? []) assert.ok(type.includes(JSON.stringify(value)), `${name}.${field} omits ${value}`);
    }
    assert.ok(code.some(example => example.lang === "json" &&
      JSON.parse(example.code).createSurface.components.some(item => item.component === name)), name + " has no example");
  }
  const icons = words(find("Icon (A2UI)").text);
  for (const icon of properties(schema.components.Icon).name.oneOf[0].enum) assert.ok(icons.has(icon), "Missing icon " + icon);

  const functions = fields(find("Basic functions").text);
  for (const [name, definition] of Object.entries(schema.functions)) {
    const [args] = functions.get(name) ?? assert.fail("Missing function " + name);
    assert.deepEqual([...args.matchAll(/`(\w+)`/gu)].map(match => match[1]).sort(),
      Object.keys(definition.properties.args.properties).sort(), name);
  }
});

test("documented style hooks exist in the build", async () => {
  const css = await read("dist/styles.css");
  let scripts = "";
  for await (const path of glob("dist/**/*.js", { cwd: root })) scripts += await read(path.replaceAll("\\", "/"));
  const text = guide.map(section => section.text).join("\n");
  const variables = new Set(text.match(/--oc-[\w-]+/gu));
  const slots = new Set(text.match(/(?<!-)\boc-[\w-]+/gu));
  assert.ok(variables.size > 20 && slots.size > 30);
  assert.deepEqual([...variables].filter(name => !css.includes(name + ":")), []);
  // The build joins "oc-" and the direction or panel kind at run time.
  const computed = /^oc-(?:row|column|dialog|sheet|drawer)$/u;
  assert.deepEqual([...slots].filter(name => !computed.test(name) && !scripts.includes(`"${name}"`)), []);
});
