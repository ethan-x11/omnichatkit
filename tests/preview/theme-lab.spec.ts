import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { compile } from "tailwindcss";

const route = "/v1-ui-lab";
const scope = "[data-omnichat-root]";

test("the lab renders all three scopes on the server", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    expect(await page.locator(scope).evaluateAll(nodes => nodes.map(n => n.getAttribute("data-theme"))))
      .toEqual(["light", "dark", "high-contrast"]);
    await expect(page.locator(scope).nth(1)).toHaveCSS("color-scheme", "dark");
  } finally {
    await page.close();
  }
});

test("the lab updates live previews without changing the host and respects Tailwind overrides", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(route);
  const roots = page.locator(scope);
  const host = () => page.evaluate(() => ["html", "body", "header", "h1", "main", "label", "input"].map(selector => {
    const node = document.querySelector(selector);
    if (!node) throw new Error("Missing host element " + selector);
    const css = getComputedStyle(node);
    const tokens = Array.from(css).filter(name => name.startsWith("--oc-"));
    if (tokens.length) throw new Error("Host inherited " + tokens.join(", "));
    return [css.backgroundColor, css.color, css.boxSizing, css.margin, css.font, css.padding, css.colorScheme];
  }));
  const before = await host();
  const violet = page.getByRole("button", { name: "Violet", exact: true });
  const swatch = await violet.boundingBox();
  expect(swatch?.width).toBe(swatch?.height);
  const hues = () => roots.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).getPropertyValue("--oc-seed-h")));
  const initial = await hues();
  await violet.click();
  expect(await hues()).toEqual(["285", "285", "285"]);
  await page.getByRole("slider", { name: "Hue" }).press("ArrowRight");
  expect(await hues()).toEqual(["286", "286", "286"]);
  await page.getByRole("slider", { name: "Chroma" }).press("Home");
  await expect(roots.first()).toHaveCSS("--oc-seed-c", "0");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  expect(await hues()).toEqual(initial);
  expect(await host()).toEqual(before);

  const tokens = readFileSync("temp/preview-project/frontend-modules-test/.yalc/omnichatkit/dist/tokens.css", "utf8");
  const compiler = await compile(tokens + "\n@tailwind utilities;");
  const utility = "bg-oc-surface-raised";
  const light = roots.first();
  // Next.js normalizes OKLCH to Lab. Compare with the same stylesheets loaded throughout.
  await page.addStyleTag({ content: compiler.build([utility]) });
  const original = await light.evaluate(node => getComputedStyle(node).backgroundColor);
  await light.evaluate((node, className) => { node.classList.add(className); }, utility);
  await expect(light).not.toHaveCSS("background-color", original);
  await light.evaluate((node, className) => { node.classList.remove(className); }, utility);
  await expect(light).toHaveCSS("background-color", original);
  expect(await host()).toEqual(before);
  expect(errors).toEqual([]);
});

test("single and comparison views keep ticket interactions local and copy the chosen theme", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(route);
  const roots = page.locator(scope);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  await roots.nth(1).getByRole("button", { name: "View ticket" }).click();
  await expect(page.getByText("Platform 4", { exact: true })).toHaveCount(1);
  await roots.nth(1).getByRole("button", { name: "Hide ticket" }).press("Enter");
  await expect(page.getByText("Platform 4", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Single", exact: true }).click();
  await expect(roots).toHaveCount(1);
  await page.getByRole("button", { name: "High contrast", exact: true }).click();
  await expect(roots).toHaveAttribute("data-theme", "high-contrast");
  await page.getByRole("button", { name: "Violet", exact: true }).click();
  await roots.getByRole("button", { name: /Copy/ }).click();
  await expect(roots).toContainText("Copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('theme="high-contrast"');
  expect(copied).toContain("accentHue: 285");
  expect(await fits()).toBe(true);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(roots).toHaveCount(3);
  expect(await fits()).toBe(true);
});
