import { Buffer } from "node:buffer";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { clampRgb, formatHex, formatHex8, parse } from "culori";
import { JSDOM } from "jsdom";
import { transform } from "lightningcss";

function hex(color) {
  const rgb = clampRgb(color);
  return rgb.alpha < 1 ? formatHex8(rgb) : formatHex(rgb);
}

function fallbacks(css) {
  const { window } = new JSDOM();
  try {
    const sheet = new window.CSSStyleSheet();
    sheet.replaceSync(css);
    const basic = [];
    const relative = [];
    for (const rule of sheet.cssRules[0].cssRules) {
      if (!(rule instanceof window.CSSStyleRule)) continue;
      const { selectorText, style } = rule;
      const declarations = [];
      for (const name of Array.from(style)) {
        const value = style.getPropertyValue(name);
        // Aliases inherit the fallback of their target. Relative states need each theme's own accent.
        if (!value.startsWith("oklch(") || value.startsWith("oklch(from ")) continue;
        const resolved = value.replace(/var\((--oc-seed-[ch])\)/gu, (_, key) => style.getPropertyValue(key));
        const color = parse(resolved);
        if (color?.mode !== "oklch") throw new Error("Cannot resolve " + name + " in " + selectorText);
        declarations.push(`    ${name}: ${hex(color)};`);
        if (name === "--oc-accent") {
          relative.push(`  ${selectorText} {
    --oc-accent-hover: ${hex({ ...color, l: color.l - 0.05 })};
    --oc-accent-active: ${hex({ ...color, l: color.l - 0.09 })};
    --oc-accent-subtle: ${hex({ ...color, alpha: 0.12 })};
  }`);
        }
      }
      if (declarations.length) basic.push(`  ${selectorText} {\n${declarations.join("\n")}\n  }`);
    }
    return `
@layer omnichat {
@supports not (color: oklch(0 0 0)) {
${basic.join("\n")}
}
@supports not (color: oklch(from red l c h)) {
${relative.join("\n")}
}
}
`;
  } finally {
    window.close();
  }
}

const source = new URL("../src/styles/", import.meta.url);
const dist = new URL("../dist/", import.meta.url);
const css = await readFile(new URL("tokens.css", source), "utf8");
const tokens = Buffer.from(css + fallbacks(css));
const styles = await readFile(new URL("styles.css", source));

// Tailwind consumes the aliases in tokens.css. Other hosts need just the resolved CSS rules.
const { code } = transform({
  filename: "styles.css",
  code: Buffer.concat([tokens, styles]),
  minify: true,
  visitor: { Rule: { unknown: { theme: () => [] } } },
});

await mkdir(dist, { recursive: true });
await writeFile(new URL("tokens.css", dist), tokens);
await writeFile(new URL("styles.css", dist), code);
