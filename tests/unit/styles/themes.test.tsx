import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { accentSeedStyle } from "../../../src/ui";

const sheet = new CSSStyleSheet();
sheet.replaceSync(readFileSync("src/styles/tokens.css", "utf8"));
const layer = sheet.cssRules[0];
if (!(layer instanceof CSSLayerBlockRule)) throw new Error("Missing token layer");
const rules = Array.from(layer.cssRules);

function declarations(theme: string) {
  const root = document.createElement("div");
  root.dataset.omnichatRoot = "";
  root.dataset.theme = theme;
  const properties = new Map<string, string>();
  for (const rule of rules) {
    if (!(rule instanceof CSSStyleRule) || !root.matches(rule.selectorText)) continue;
    for (const name of Array.from(rule.style)) properties.set(name, rule.style.getPropertyValue(name));
  }
  return properties;
}

const light = declarations("light");
const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

test("an accent seed sets only the local numeric CSS properties, including zero", () => {
  expect(accentSeedStyle({ accentHue: 285, accentChroma: 0.18 })).toEqual({
    "--oc-seed-h": "285", "--oc-seed-c": "0.18",
  });
  expect(accentSeedStyle({ accentHue: 0, accentChroma: 0 })).toEqual({
    "--oc-seed-h": "0", "--oc-seed-c": "0",
  });
});

test("rejects invalid hue and chroma before producing CSS", () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    expect(() => accentSeedStyle({ accentHue: invalid, accentChroma: 0.1 })).toThrow(RangeError);
    expect(() => accentSeedStyle({ accentHue: 30, accentChroma: invalid })).toThrow(RangeError);
  }
  expect(() => accentSeedStyle({ accentHue: 90, accentChroma: -0.01 })).toThrow(RangeError);
});

test.each(["neutral", "accent", "destructive", "warning", "success"])("%s has an ordered OKLCH scale", name => {
  let previous = 1;
  for (const step of steps) {
    const key = "--oc-" + name + "-" + String(step);
    const value = light.get(key);
    expect(value, key).toMatch(/^oklch\([\d.]+ [\d.]+ [\d.]+\)$/);
    const [l = NaN, c = NaN, h = NaN] = (value ?? "").slice(6, -1).split(" ").map(Number);
    expect(l).toBeGreaterThanOrEqual(0.08);
    expect(l).toBeLessThanOrEqual(0.99);
    expect(l).toBeLessThan(previous);
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThanOrEqual(0.24);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(360);
    previous = l;
  }
});

test.each(["light", "dark", "high-contrast"])("%s maps all component surfaces to theme colors", theme => {
  const colors = declarations(theme);
  for (const name of [
    "bubble-user-bg", "bubble-assistant-bg", "tool-surface", "reasoning-surface", "a2ui-card-bg", "a2ui-card-nested-bg",
  ]) {
    const alias = colors.get("--oc-" + name);
    expect(alias, name).toMatch(/^var\(--oc-[\w-]+\)$/);
    expect(colors.has((alias ?? "").slice(4, -1))).toBe(true);
  }
  expect(colors.get("--oc-a2ui-card-bg")).toBe("var(--oc-surface-raised)");
  expect(colors.get("--oc-a2ui-card-nested-bg")).toBe("var(--oc-surface)");
  if (theme !== "light") expect(colors.get("--oc-bg")).not.toBe(light.get("--oc-bg"));
});
