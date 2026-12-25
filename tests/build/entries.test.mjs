import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import file from "@size-limit/file";
import rolldown from "@size-limit/rolldown";
import sizeLimit from "size-limit";

const root = new URL("../../", import.meta.url);
const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const require = createRequire(import.meta.url);

/** Every file with code of its own ships a source map. A file that only re-exports chunks has none, so check the chunks. */
async function assertMapped(url) {
  const output = await readFile(url, "utf8");
  if (!output.includes("sourceMappingURL=")) {
    const chunks = [...output.matchAll(/["'](\.{1,2}\/[^"']+\.c?js)["']/gu)].map(([, path]) => path);
    assert.ok(chunks.length > 0, `${url} has neither a source map nor a chunk`);
    assert.doesNotMatch(output, /\bfunction\b|\bclass\b|=>/u, `${url} has code without a source map`);
    for (const path of chunks) await assertMapped(new URL(path, url));
    return;
  }
  const file = basename(fileURLToPath(url));
  assert.ok(output.includes(`sourceMappingURL=${file}.map`), url.href);
  const map = JSON.parse(await readFile(new URL(`${url.href}.map`), "utf8"));
  assert.equal(map.version, 3, url.href);
  assert.equal(map.file, file);
  assert.ok(map.sources.length > 0 && map.mappings.length > 0, url.href);
}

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
      await assertMapped(new URL(path, root));
    }
  });
}

test("a consumer of all UI primitives can tree-shake the Markdown parser", async t => {
  const ui = await import(pkg.name + "/ui");
  // SDD §§9.1 and 12.2 cover all 23 primitives. Include every helper and theme export too.
  const names = Object.keys(ui).filter(name => name !== "MarkdownView").sort();
  const limits = JSON.parse(await readFile(new URL(".size-limit.json", root), "utf8"));
  const budget = limits.find(item => item.name === pkg.name + "/ui");
  assert.equal(budget.import, `{ ${names.join(", ")} }`, "The UI budget must cover every export except MarkdownView");
  const path = fileURLToPath(new URL(pkg.exports["./ui"].import, root));
  const options = { files: [path], ignore: Object.keys(pkg.peerDependencies), gzip: true };
  const [primitives, initial, total] = await sizeLimit([rolldown, file], {
    cwd: fileURLToPath(root),
    checks: [
      { ...options, import: { [path]: budget.import } },
      { ...options, entry: ["index"] },
      { ...options },
    ],
  });
  t.diagnostic(`UI gzip bytes for primitives ${primitives.size}, initial ${initial.size}, lazy ${total.size - initial.size}, total ${total.size}`);
  assert.ok(primitives.size <= 22000, `UI primitives total ${primitives.size} B gzip`);
  assert.ok(initial.size <= 22000, `Initial UI totals ${initial.size} B gzip`);
});

test("the lazy Markdown renderer works from ESM and CommonJS", async () => {
  for (const ui of [await import(pkg.name + "/ui"), require(pkg.name + "/ui")]) {
    const view = createElement(ui.MarkdownView, null, "~~Old~~ [link](https://example.org) [blocked](javascript:test)");
    const stream = await renderToReadableStream(view);
    await stream.allReady;
    const html = await new globalThis.Response(stream).text();
    assert.match(html, /<del>Old<\/del>/);
    assert.match(html, /rel="noopener noreferrer"/);
    assert.doesNotMatch(html, /javascript:/);
  }
});

test("both CSS exports ship scoped sRGB fallbacks, including alpha and out-of-gamut channels", async () => {
  const { JSDOM } = await import("jsdom");
  const { window } = new JSDOM();
  try {
    for (const filename of ["tokens.css", "styles.css"]) {
      const sheet = new window.CSSStyleSheet();
      sheet.replaceSync(await readFile(new URL("dist/" + filename, root), "utf8"));
      const rules = Array.from(sheet.cssRules).flatMap(layer => {
        assert.equal(layer.name, "omnichat");
        return Array.from(layer.cssRules);
      });
      const bySelector = condition => {
        const block = rules.find(rule => rule.conditionText?.replace(/\s+/gu, "") === condition);
        assert.ok(block, filename + " missing " + condition);
        return new Map(Array.from(block.cssRules, rule => [rule.selectorText, rule.style]));
      };
      const basic = bySelector("not(color:oklch(000))");
      const relative = bySelector("not(color:oklch(fromredlch))");
      const expected = [
        ["#6daaf8", "#5e9ae7", "#528ed9"],
        ["#004ead", "#003f9c", "#00328f"],
        ["#005864", "#004a55", "#003f4a"],
      ];
      const themes = rules.filter(rule => rule.selectorText);
      const accents = themes.filter(rule => rule.style.getPropertyValue("--oc-accent"));
      assert.equal(accents.length, 3);
      for (const [index, rule] of accents.entries()) {
        const fallback = basic.get(rule.selectorText);
        const states = relative.get(rule.selectorText);
        for (const name of Array.from(rule.style)) {
          const value = rule.style.getPropertyValue(name);
          if (value.startsWith("oklch(") && !value.startsWith("oklch(from")) {
            assert.match(fallback.getPropertyValue(name), /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu, name);
          }
        }
        const [accent, hover, active] = expected[index];
        assert.equal(fallback.getPropertyValue("--oc-accent"), accent);
        assert.equal(states.getPropertyValue("--oc-accent-hover"), hover);
        assert.equal(states.getPropertyValue("--oc-accent-active"), active);
        assert.equal(states.getPropertyValue("--oc-accent-subtle"), accent + "1f");
      }
    }
  } finally {
    window.close();
  }
});

test("all eight gzip budgets measure the corresponding published files", async () => {
  const limits = JSON.parse(await readFile(new URL(".size-limit.json", root), "utf8"));
  const budgets = {
    "./core": 18, "./a2ui": 40, "./a2ui/catalog-basic": 88, "./ui": 22,
    "./motion": 26, ".": 221, "./server": 25, "./styles.css": 15,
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
