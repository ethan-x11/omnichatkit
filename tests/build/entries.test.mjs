import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = new URL("../../", import.meta.url);
const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const require = createRequire(import.meta.url);

for (const [subpath, targets] of Object.entries(pkg.exports)) {
  if (subpath.endsWith(".css")) continue;
  const specifier = pkg.name + subpath.slice(1);

  test(`${specifier} resolves in both module formats and ships mapped declarations`, async () => {
    assert.equal(import.meta.resolve(specifier), new URL(targets.import, root).href);
    assert.equal(require.resolve(specifier), fileURLToPath(new URL(targets.require, root)));
    await import(specifier);
    require(specifier);

    for (const path of [targets.import, targets.require, targets.types]) {
      const output = await readFile(new URL(path, root), "utf8");
      assert.ok(output.includes(`sourceMappingURL=${basename(path)}.map`), path);
      const map = JSON.parse(await readFile(new URL(`${path}.map`, root), "utf8"));
      assert.equal(map.version, 3, path);
      assert.equal(map.file, basename(path));
      assert.ok(map.sources.length > 0 && map.mappings.length > 0, path);
    }
  });
}
