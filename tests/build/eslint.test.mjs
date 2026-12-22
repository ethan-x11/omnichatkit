import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

const eslint = new ESLint();

async function lint(source, filePath = "src/ui/index.ts") {
  const [result] = await eslint.lintText(source, { filePath });
  assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));
  return result.messages.map(message => message.ruleId);
}

test("strict TypeScript checks catch explicit any and unhandled promises", async () => {
  const rules = await lint("export function read(value: any) { Promise.resolve(); return value; }");
  assert.ok(rules.includes("@typescript-eslint/no-explicit-any"));
  assert.ok(rules.includes("@typescript-eslint/no-floating-promises"));
});

test("rejects rehype-raw in static imports, re-exports, dynamic imports and require", async () => {
  for (const source of [
    'import "rehype-raw";',
    'export { default as raw } from "rehype-raw";',
    'export * from "rehype-raw/lib/index.js";',
    'export const raw = import("rehype-raw");',
    'export const raw = import(`rehype-raw/lib/index.js`);',
    'import raw = require("rehype-raw"); export { raw };',
    'export const raw = require("rehype-raw");',
  ]) {
    for (const path of ["src/ui/index.ts", "src/server/index.ts"]) {
      const rules = await lint(source, path);
      assert.ok(rules.some(id => id === "no-restricted-imports" || id === "no-restricted-syntax"), source);
    }
  }
});

test("blocks direct and indirect process access in browser-reachable code", async () => {
  for (const path of [
    "src/index.ts", "src/ui/index.ts", "src/motion/index.ts",
    "src/a2ui/catalog-basic/index.ts", "src/core/index.ts",
  ]) {
    const rules = await lint("export const value = process.env.PROVIDER_KEY;", path);
    assert.ok(rules.includes("no-restricted-globals"), path);
  }
  for (const source of [
    'export const value = process["env"]?.["PROVIDER_KEY"];',
    "export const { env } = process;",
    "export const value = globalThis.process.env.PROVIDER_KEY;",
    "export const { process: runtime } = globalThis;",
    "const runtime = process; export const value = runtime.env;",
    'export { env } from "node:process";',
    'export const runtime = import("process");',
  ]) {
    const rules = await lint(source);
    assert.ok(rules.some(id => id?.startsWith("no-restricted-")), source);
  }
});

test("allows server environment access, local names and plain Markdown text", async () => {
  assert.deepEqual(await lint("export const value = process.env.PROVIDER_KEY;", "src/server/index.ts"), []);
  assert.deepEqual(await lint('export const read = (process: { env: string }) => process.env;'), []);
  assert.deepEqual(await lint('export const text = "process.env and rehype-raw";'), []);
  assert.deepEqual(await lint('import "rehype-raw-example";'), []);
});
