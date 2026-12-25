import { readFileSync } from "node:fs";
import { transform } from "lightningcss";
import { compile } from "tailwindcss";
import { expect, test } from "vitest";

const tokens = readFileSync("src/styles/tokens.css", "utf8");
const styles = readFileSync("src/styles/styles.css", "utf8");
const colors = [
  "bg", "surface", "surface-raised", "fg", "fg-muted", "border",
  "accent", "accent-fg", "destructive", "warning", "success", "ring",
  "accent-hover", "accent-active", "accent-subtle",
  "bubble-user-bg", "bubble-assistant-bg", "tool-surface", "reasoning-surface", "a2ui-card-bg", "a2ui-card-nested-bg",
  "a2ui-border", "a2ui-fill",
];

test.each([["tokens.css", tokens], ["styles.css", styles]])("%s keeps every selector inside the library layer and root", (filename, css) => {
  let rules = 0;
  transform({
    filename, code: Buffer.from(css),
    visitor: {
      StyleSheet(sheet) {
        for (const rule of sheet.rules) {
          expect(rule).toMatchObject({ type: "layer-block", value: { name: ["omnichat"] } });
        }
      },
      Rule: {
        style(rule) {
          rules++;
          for (const selector of rule.value.selectors) {
            expect(selector[0]).toMatchObject({ type: "attribute", name: "data-omnichat-root", operation: null });
          }
          expect(rule.value.declarations.importantDeclarations).toHaveLength(0);
          if (filename === "tokens.css") {
            for (const declaration of rule.value.declarations.declarations) {
              expect(declaration.property).toBe("custom");
              if (declaration.property === "custom") expect(declaration.value.name).toMatch(/^--oc-/);
            }
          }
        },
      },
    },
  });
  expect(rules).toBeGreaterThan(0);
});

test("Tailwind v4 utilities resolve the scoped colors directly without exporting host theme variables", async () => {
  const compiler = await compile(tokens + "\n@tailwind utilities;");
  const css = compiler.build(colors.map(name => "bg-oc-" + name).concat("text-oc-fg", "border-oc-border", "ring-oc-ring"));
  expect(css).toContain("@layer omnichat");
  expect(css).not.toMatch(/:root|:host|--color-oc-/);
  for (const name of colors) {
    expect(css).toContain("--oc-" + name + ":");
    expect(css).toContain(".bg-oc-" + name + " {");
    expect(css).toContain("background-color: var(--oc-" + name + ")");
  }
  expect(css).toContain("color: var(--oc-fg)");
  expect(css).toContain("border-color: var(--oc-border)");
  expect(css).toContain("--tw-ring-color: var(--oc-ring)");
});

test("a host theme retains its unprefixed Tailwind color utilities", async () => {
  const compiler = await compile("@theme { --color-accent: coral; }\n" + tokens + "\n@tailwind utilities;");
  const css = compiler.build(["bg-accent", "bg-oc-accent"]);
  expect(css).toContain("background-color: var(--color-accent)");
  expect(css).toContain("background-color: var(--oc-accent)");
  expect(css).toContain("--color-accent: coral");
});
