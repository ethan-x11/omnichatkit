import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { renderedContrast } from "./contrast";

const route = "/v2-ui-lab/surfaces";

test("each theme alternates card surfaces with contrasting borders and readable feedback", async ({ page }) => {
  await page.goto(route);
  for (const name of ["Light", "Dark", "High contrast"]) {
    const region = page.getByRole("region", { name, exact: true });
    const cards = region.locator('[data-slot="oc-card"]');
    await expect(cards).toHaveCount(2);
    const [outer, inner] = await cards.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
    expect(inner).not.toBe(outer);
    for (const card of await cards.all()) {
      expect(await renderedContrast(card, "borderTopColor")).toBeGreaterThanOrEqual(3);
    }
    for (const slot of ["badge", "avatar", "alert"]) {
      expect(await renderedContrast(region.locator('[data-slot="oc-' + slot + '"]'))).toBeGreaterThanOrEqual(4.5);
    }
    await expect(region.getByRole("separator")).toHaveCount(3);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(item => item.id)).toEqual([]);
});

test("loading keeps layout stable and toasts stay local without covering the platform alert", async ({ page }) => {
  await page.goto("/v2-ui-lab");
  await page.getByRole("link", { name: "Surfaces" }).click();
  await expect(page).toHaveURL(route);
  const region = page.getByRole("region", { name: "Dark", exact: true });
  const loading = region.getByRole("button", { name: "Loading" });
  const height = () => region.evaluate(node => node.getBoundingClientRect().height);
  const before = await height();
  await loading.click();
  await expect(region.locator('[data-slot="oc-skeleton"]').first()).toBeVisible();
  await expect(page.getByText("Aiko Tanaka", { exact: true }).filter({ visible: true })).toHaveCount(2);
  expect(await height()).toBe(before);
  await loading.press("Space");
  await expect(region.getByText("Aiko Tanaka")).toBeVisible();

  const trigger = region.getByRole("button", { name: "Test toast" });
  await trigger.press("Enter");
  const toast = page.getByRole("status");
  await expect(toast).toHaveCount(1);
  await expect(toast).toContainText("Your train is boarding.");
  const message = await toast.boundingBox();
  const alert = await region.getByRole("note").boundingBox();
  if (!message || !alert) throw new Error("Missing feedback");
  expect(message.y + message.height).toBeLessThanOrEqual(alert.y);
  await page.keyboard.press("Tab");
  await expect(toast.getByRole("button")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toast).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
