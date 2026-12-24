import assert from "node:assert/strict";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { linkPreview } from "../../scripts/link-preview.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "omnichatkit preview "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const preview = join(root, "temp/preview-project/frontend-modules-test");
  const local = join(preview, ".yalc/omnichatkit");
  const pkg = { name: "omnichatkit", version: "1.0.0", exports: { ".": "./dist/index.js" } };
  const app = { name: "omnichatkit-preview", private: true, dependencies: { omnichatkit: "file:.yalc/omnichatkit" } };
  mkdirSync(preview, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify(pkg));
  writeFileSync(join(preview, "package.json"), JSON.stringify(app));
  const commands = [];
  function run(command, cwd) {
    commands.push(command);
    if (cwd === root) {
      if (command === "pnpm run build") {
        mkdirSync(join(root, "dist"), { recursive: true });
        writeFileSync(join(root, "dist/index.js"), "export default 42;");
      } else if (command.startsWith("npm pack ")) {
        return JSON.stringify([{ files: [{ path: "package.json" }, { path: "dist/index.js" }] }]);
      } else {
        assert.equal(command, "yalc publish --no-scripts");
      }
    } else {
      assert.equal(cwd, preview);
      if (command.startsWith("yalc add ")) {
        assert.match(command, /^yalc add omnichatkit@1\.0\.0 --pure --no-scripts$/);
        mkdirSync(join(local, "dist"), { recursive: true });
        for (const path of ["package.json", "dist/index.js"]) {
          copyFileSync(join(root, path), join(local, path));
        }
      } else if (command.startsWith("npm install ")) {
        mkdirSync(join(preview, "node_modules"), { recursive: true });
        symlinkSync(local, join(preview, "node_modules/omnichatkit"), "junction");
      } else {
        assert.equal(command, "npm run verify:rsc");
      }
    }
  }
  return { root, preview, local, commands, run };
}

test("links a fresh preview and refreshes the pinned yalc copy without reinstalling", t => {
  const { root, preview, local, commands, run } = fixture(t);
  linkPreview(root, run);
  writeFileSync(join(local, "dist/index.js"), "stale");
  linkPreview(root, run);
  assert.equal(readFileSync(join(preview, "node_modules/omnichatkit/dist/index.js"), "utf8"), "export default 42;");
  assert.equal(commands.filter(command => command.startsWith("npm install ")).length, 1);
  assert.equal(commands.filter(command => command.startsWith("yalc publish ")).length, 2);
});

test("stops before publication on a build failure", t => {
  const { root, local } = fixture(t);
  assert.throws(() => linkPreview(root, () => { throw new Error("build failed"); }), /build failed/);
  assert.equal(existsSync(local), false);
});

test("rejects a redirected yalc directory before writing to it", t => {
  const { root, local, commands, run } = fixture(t);
  const legacy = join(root, "legacy");
  mkdirSync(legacy);
  symlinkSync(legacy, dirname(local), "junction");
  assert.throws(() => linkPreview(root, run), /redirected/);
  assert.deepEqual(commands, []);
});

test("rejects stale files even when yalc reports success", t => {
  const { root, local, run } = fixture(t);
  assert.throws(() => linkPreview(root, (command, cwd) => {
    const result = run(command, cwd);
    if (command.startsWith("yalc add ")) writeFileSync(join(local, "dist/index.js"), "stale");
    return result;
  }), /dist\/index\.js/);
});
