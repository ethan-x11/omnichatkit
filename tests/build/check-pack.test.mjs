import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { checkPack } from "../../scripts/check-pack.mjs";

const project = fileURLToPath(new URL("../../", import.meta.url));

/** A small valid package. The list matches its files unless a test replaces it. */
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "omnichatkit pack "));
  t.after(() => { rmSync(root, { recursive: true, force: true }); });
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const manifest = {
    name: "omnichatkit", version: "1.0.0", main: "./dist/index.cjs", types: "./dist/index.d.ts",
    exports: {
      ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
      "./mcp": { import: "./dist/adapters/mcp.js", require: "./dist/adapters/mcp.cjs" },
      "./styles.css": "./dist/styles.css",
    },
    dependencies: { react: "^19.2.0" },
  };
  const client = 'const info = { clientInfo: { name: "omnichatkit", version: "1.0.0" } };';
  write("package.json", JSON.stringify(manifest));
  write("README.md", "# Kit\n");
  write("LICENSE", "License\n");
  write("CHANGELOG.md", "# kit\n\n## 1.0.0\n");
  write("src/index.ts", "");
  write("dist/index.js", 'import "./chunk-1.js";\nconst view = () => import("./lazy-1.js");\n');
  write("dist/index.js.map", JSON.stringify({ sources: ["../src/index.ts"] }));
  write("dist/index.cjs", "");
  write("dist/index.d.ts", 'export { a } from "./types-1.js";\n');
  write("dist/types-1.d.ts", "");
  write("dist/chunk-1.js", "");
  write("dist/lazy-1.js", "");
  write("dist/adapters/mcp.js", client);
  write("dist/adapters/mcp.cjs", client);
  write("dist/styles.css", "");
  const list = () => ["LICENSE", "README.md", "package.json",
    ...readdirSync(join(root, "dist"), { recursive: true, withFileTypes: true }).filter(item => item.isFile())
      .map(item => join(item.parentPath, item.name).slice(root.length + 1).replaceAll("\\", "/"))];
  return { root, write, manifest, list };
}

test("the package holds only the build, README and license", () => {
  assert.deepEqual(checkPack(project), []);
});

test("accepts chunks, lazy chunks, declarations and maps that entry points use", t => {
  const { root, list } = fixture(t);
  assert.deepEqual(checkPack(root, { list }), []);
});

for (const [name, path, text, expected] of [
  ["an old chunk", "dist/chunk-0.js", "", ["dist/chunk-0.js: no entry point uses this file"]],
  ["a test in the build", "dist/kit.test.js", "", ["dist/kit.test.js: no entry point uses this file"]],
  ["another file type", "dist/debug.log", "", ["dist/debug.log: unexpected file"]],
  ["a local path", "dist/chunk-1.js", 'const at = "C:\\\\Users\\\\me";', ["dist/chunk-1.js: contains a local path"]],
  ["a credential", "dist/chunk-1.js", `const key = "ghp_${"a1".repeat(18)}";`, ["dist/chunk-1.js: contains a credential"]],
  ["a map to a test", "dist/index.js.map", JSON.stringify({ sources: ["../tests/index.test.ts"] }),
    ["dist/index.js.map: maps to ../tests/index.test.ts outside src"]],
  ["an old MCP client version", "dist/adapters/mcp.js", 'const info = { clientInfo: { name: "omnichatkit", version: "0.9.0" } };',
    ["dist/adapters/mcp.js: reports version 0.9.0, expected 1.0.0"]],
  ["a version without notes", "CHANGELOG.md", "# kit\n\n## 0.9.0\n", ["CHANGELOG.md: no notes for 1.0.0"]],
]) {
  test(`reports ${name}`, t => {
    const { root, write, list } = fixture(t);
    write(path, text);
    assert.deepEqual(checkPack(root, { list }), expected);
  });
}

test("reports files outside the build and files left out of the package", t => {
  const { root, write, list } = fixture(t);
  write("tests/index.test.ts", "");
  const files = [...list().filter(path => path !== "dist/styles.css" && path !== "LICENSE"), "tests/index.test.ts"];
  assert.deepEqual(checkPack(root, { list: () => files }), [
    "LICENSE: missing from the package",
    "dist/styles.css: missing from the package",
    "tests/index.test.ts: unexpected file",
    "dist/styles.css: package.json refers to a missing file",
  ]);
});

test("reports install scripts and dependencies that users cannot install", t => {
  const { root, write, manifest, list } = fixture(t);
  write("package.json", JSON.stringify({
    ...manifest, scripts: { postinstall: "node setup.js", test: "node --test" },
    dependencies: { react: "^19.2.0", kit: "workspace:*" },
  }));
  assert.deepEqual(checkPack(root, { list }), [
    'package.json: "postinstall" would run for every user', "package.json: kit uses workspace:*",
  ]);
});

test("Changesets publishes publicly from main", () => {
  const config = JSON.parse(readFileSync(join(project, ".changeset/config.json"), "utf8"));
  assert.equal(config.access, "public");
  assert.equal(config.baseBranch, "main");
});
