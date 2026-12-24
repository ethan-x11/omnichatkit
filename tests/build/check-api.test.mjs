import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { checkApi } from "../../scripts/check-api.mjs";

const project = fileURLToPath(new URL("../../", import.meta.url));
const quiet = { log() {} };
const declarations = `
type Mode = { size: number };
export type Modes = { first: Mode };
interface Options { limit: number; sides: Pick<DOMRect, "top" | "left"> | null }
/** Starts the kit. */
export declare function start(options: Options): void;
export {};
`;

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "omnichatkit api "));
  t.after(() => { rmSync(root, { recursive: true, force: true }); });
  mkdirSync(join(root, "dist"));
  copyFileSync(join(project, "api-extractor.json"), join(root, "api-extractor.json"));
  writeFileSync(join(root, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", types: [] }, include: ["dist"] }));
  writeFileSync(join(root, "dist/index.d.ts"), declarations);
  writeFileSync(join(root, "dist/ui.d.ts"), "export declare const size: number;\n");
  const entries = names => {
    const exports = Object.fromEntries(names.map(name =>
      [name === "index" ? "." : `./kit/${name}`, { types: { import: `./dist/${name}.d.ts` } }]));
    exports["./styles.css"] = { types: "./dist/css.d.cts" };
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "kit", version: "1.0.0", exports }));
  };
  entries(["index", "ui"]);
  return { root, entries, write: text => { writeFileSync(join(root, "dist/index.d.ts"), text); } };
}

test("the package API matches its committed reports", () => {
  assert.deepEqual(checkApi(project, quiet), []);
});

test("no published signature hides an any behind a shortened type", () => {
  const reports = readdirSync(join(project, "etc"));
  assert.ok(reports.length > 0);
  for (const file of reports) assert.doesNotMatch(readFileSync(join(project, "etc", file), "utf8"), /elided|\bany\b/, file);
});

test("reports missing files without creating them, then locks every JS entry", t => {
  const { root } = fixture(t);
  assert.deepEqual(checkApi(root, quiet), [".: no API report", "./kit/ui: no API report"]);
  assert.equal(existsSync(join(root, "etc")), false);
  assert.deepEqual(checkApi(root, { ...quiet, update: true }), []);
  assert.match(readFileSync(join(root, "etc/kit.api.md"), "utf8"), /export function start\(options: Options\): void;/);
  assert.match(readFileSync(join(root, "etc/kit-ui.api.md"), "utf8"), /export const size: number;/);
  assert.deepEqual(checkApi(root, quiet), []);
});

for (const [change, from, to] of [
  ["a removed export", "export declare function start(options: Options): void;", "export {};"],
  ["a new export", "/** Starts", "export declare const extra: string;\n/** Starts"],
  ["a changed union member", '"left"', '"right"'],
  ["an export marked internal", "Starts the kit.", "@internal Starts the kit."],
  ["a changed type that is reachable but not exported", "limit: number", "limit: string"],
]) {
  test(`rejects ${change} and shows the difference`, t => {
    const { root, write } = fixture(t);
    checkApi(root, { ...quiet, update: true });
    const report = readFileSync(join(root, "etc/kit.api.md"), "utf8");
    write(declarations.replace(from, to));
    const problems = checkApi(root, quiet);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^\.: the public API differs from its report\n/);
    assert.match(problems[0], /^[-+]\s*(export|limit|sides|\/\/ @internal)/m);
    assert.equal(readFileSync(join(root, "etc/kit.api.md"), "utf8"), report);
  });
}

test("ignores reworded comments, moved lines and reordered unions", t => {
  const { root, write } = fixture(t);
  checkApi(root, { ...quiet, update: true });
  const report = readFileSync(join(root, "etc/kit.api.md"), "utf8");
  write("\n\n\n" + declarations.replace("Starts the kit.", "Starts everything, see {braces}.")
    .replace('Pick<DOMRect, "top" | "left"> | null', 'null | Pick<DOMRect, "left" | "top">'));
  assert.deepEqual(checkApi(root, quiet), []);
  assert.deepEqual(checkApi(root, { ...quiet, update: true }), []);
  assert.equal(readFileSync(join(root, "etc/kit.api.md"), "utf8"), report);
});

test("rejects a declaration error instead of locking it", t => {
  const { root, write } = fixture(t);
  write(`import type { Gone } from "missing-package";\n${declarations}export declare const broken: Gone;\n`);
  assert.match(checkApi(root, { ...quiet, update: true }).join("\n"), /Cannot find module 'missing-package'/);
  assert.equal(existsSync(join(root, "etc/kit.api.md")), false);
});

test("rejects a report whose entry was removed until it is updated", t => {
  const { root, entries } = fixture(t);
  checkApi(root, { ...quiet, update: true });
  entries(["index"]);
  assert.deepEqual(checkApi(root, quiet), ["kit-ui.api.md: package.json no longer exports this entry"]);
  assert.deepEqual(checkApi(root, { ...quiet, update: true }), []);
  assert.equal(existsSync(join(root, "etc/kit-ui.api.md")), false);
});
