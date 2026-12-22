import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const cruiser = join(repo, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs");
const config = join(repo, ".dependency-cruiser.cjs");
const globals = join(repo, "scripts/check-a2ui-globals.mjs");

function fixture(t, sources) {
  const cwd = mkdtempSync(join(tmpdir(), "omnichatkit-deps-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const files = {
    "tsconfig.json": '{"compilerOptions":{"module":"esnext","verbatimModuleSyntax":true}}',
    "node_modules/react/index.js": "",
    "node_modules/react/jsx-runtime.js": "",
    "node_modules/react-dom/client.js": "",
    "node_modules/hono/index.js": "",
    ...sources,
  };
  for (const [path, code] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), code);
  }
  return (...args) => {
    const result = spawnSync(process.execPath, args, { cwd, encoding: "utf8", timeout: 30000 });
    if (result.error) throw result.error;
    return { status: result.status, output: result.stdout + result.stderr };
  };
}

test("allows downward imports, catalog hooks, peer primitives and type-only exceptions", t => {
  const run = fixture(t, {
    "src/a2ui/index.ts": "export type Protocol = string;",
    "src/a2ui/validation/check.ts": "export const valid = true;",
    "src/a2ui/processor/state.ts": "export type State = string;",
    "src/core/index.ts": 'export type { Protocol } from "../a2ui";',
    "src/adapters/mcp.ts": 'import "../core";',
    "src/components/provider/context.ts": "export type Context = string;",
    "src/hooks/store.ts": 'import type { Context } from "../components/provider/context"; import "../core";',
    "src/ui/button.tsx": 'import type { Protocol } from "../core"; import "../motion"; import "react";',
    "src/motion/index.ts": 'import { type Protocol } from "../core";',
    "src/a2ui/catalog-basic/index.ts": 'import "../../ui/button"; import "../../hooks/store";',
    "src/components/chat/index.ts": 'import "../../a2ui/catalog-basic";',
    "src/components/omni-chat/index.ts": 'import "../chat";',
    "src/index.ts": 'export * from "./components/omni-chat";',
    "src/server/index.ts": 'import "../a2ui/validation/check"; import type { State } from "../a2ui/processor/state"; import "hono";',
  });
  const result = run(cruiser, "--config", config, "src");
  assert.equal(result.status, 0, result.output);
});

test("rejects inverted dependencies, cycles, React leaks and server boundary violations", t => {
  const run = fixture(t, {
    "src/a2ui/index.ts": 'import "./catalog-basic"; import "react"; import "hono";',
    "src/core/index.ts": 'import "../ui"; import "react/jsx-runtime";',
    "src/adapters/ag-ui.ts": 'import "../server"; import "../missing";',
    "src/hooks/index.ts": 'import "../components/provider/context"; import "../ui";',
    "src/components/provider/context.ts": "export const Context = 1;",
    "src/ui/index.ts": 'import "../core"; import "../hooks";',
    "src/motion/index.ts": 'import "../components/chat";',
    "src/a2ui/catalog-basic/index.ts": 'import "../../server";',
    "src/components/chat/index.ts": 'import "../omni-chat";',
    "src/components/omni-chat/index.ts": 'import "../../server";',
    "src/index.ts": 'export * from "./server";',
    "src/server/index.ts": 'import "node:fs"; import "react-dom/client"; import "../core"; import "../a2ui/processor";',
    "src/a2ui/processor/index.ts": "export const processor = {};",
    "src/core/a.ts": 'export type { B } from "./b";',
    "src/core/b.ts": 'export type { A } from "./a";',
  });
  const args = [cruiser, "--config", config, "src"];
  // The default reporter fails CI. JSON reports violations without setting the exit code.
  assert.notEqual(run(...args).status, 0);
  const { violations } = JSON.parse(run(...args, "--output-type", "json").output).summary;
  const rules = new Set(violations.map(item => item.rule.name));
  for (const rule of [
    "no-cycles", "engine-boundary", "core-boundary", "hooks-boundary",
    "hooks-context-types-only", "primitives-boundary", "catalog-boundary",
    "primitives-core-types-only", "features-boundary", "facade-boundary",
    "server-boundary", "server-engine-runtime", "server-no-node", "universal-no-react",
    "hono-server-only", "no-unresolved",
  ]) assert.ok(rules.has(rule), rule);
  assert.ok(violations.some(v => v.rule.name === "no-cycles" && v.from === "src/core/a.ts"));
  assert.equal(violations.filter(v => v.rule.name === "universal-no-react").length, 3);
});

test("isolates the engine from browser globals without rejecting local names or catalog code", t => {
  const run = fixture(t, {
    "src/a2ui/index.ts": 'export const title = document.title; window.alert(title);',
    "src/a2ui/validation/check.ts": 'export const root = globalThis.document;',
    "src/a2ui/models.ts": 'export const get = (window: string) => ({ document: window });',
    "src/a2ui/catalog-basic/index.ts": 'document.createElement("div");',
  });
  const result = run(globals);
  assert.equal(result.status, 1);
  assert.match(result.output, /index\.ts:1:\d+.*document/);
  assert.match(result.output, /index\.ts:1:\d+.*window/);
  assert.match(result.output, /check\.ts:1:\d+.*document/);
  assert.doesNotMatch(result.output, /models\.ts|catalog-basic/);
});
