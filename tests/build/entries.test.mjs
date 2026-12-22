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
  const specifier = pkg.name + subpath.slice(1);
  if (subpath.endsWith(".css")) {
    test(`${specifier} resolves to a published stylesheet with a side-effect declaration`, async () => {
      assert.equal(import.meta.resolve(specifier), new URL(targets.default, root).href);
      assert.ok(pkg.sideEffects.includes(targets.default));
      assert.ok((await readFile(new URL(targets.default, root), "utf8")).trim());
      assert.match(await readFile(new URL(targets.types, root), "utf8"), /export\s*\{\}/);
    });
    continue;
  }

  test(`${specifier} resolves in both module formats and ships mapped declarations`, async () => {
    assert.equal(import.meta.resolve(specifier), new URL(targets.import, root).href);
    assert.equal(require.resolve(specifier), fileURLToPath(new URL(targets.require, root)));
    await import(specifier);
    require(specifier);

    assert.ok(targets.types.import.endsWith(".d.ts"));
    assert.ok(targets.types.require.endsWith(".d.cts"));
    for (const path of [targets.import, targets.require, targets.types.import, targets.types.require]) {
      const output = await readFile(new URL(path, root), "utf8");
      assert.ok(output.includes(`sourceMappingURL=${basename(path)}.map`), path);
      const map = JSON.parse(await readFile(new URL(`${path}.map`, root), "utf8"));
      assert.equal(map.version, 3, path);
      assert.equal(map.file, basename(path));
      assert.ok(map.sources.length > 0 && map.mappings.length > 0, path);
    }
  });
}

test("all eight gzip budgets measure the corresponding published files", async () => {
  const limits = JSON.parse(await readFile(new URL(".size-limit.json", root), "utf8"));
  const budgets = {
    "./core": 18, "./a2ui": 24, "./a2ui/catalog-basic": 16, "./ui": 22,
    "./motion": 14, ".": 75, "./server": 12, "./styles.css": 14,
  };
  assert.equal(limits.length, Object.keys(budgets).length);
  for (const [key, kb] of Object.entries(budgets)) {
    const entry = pkg.exports[key];
    const budget = limits.find(item => item.name === pkg.name + key.slice(1));
    assert.equal(budget.path, (entry.import ?? entry.default).slice(2));
    assert.equal(budget.gzip, true);
    assert.equal(budget.limit, `${kb} KB`);
  }
});
