import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";

const route = "/v2-ui-lab/motion";

function markerOffset(trip: Locator) {
  return trip.evaluate(node => {
    const marker = node.querySelector("[aria-hidden=true] .lucide-train-front");
    const label = node.querySelector('[aria-current="step"]');
    if (!marker || !label) throw new Error("Missing train or active station");
    const train = marker.getBoundingClientRect();
    const stop = label.getBoundingClientRect();
    return Math.abs(train.x + train.width / 2 - stop.x - stop.width / 2);
  });
}

test("each motion scope advances independently and supports keyboard restart", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/v2-ui-lab");
  await page.getByRole("link", { name: "Motion", exact: true }).click();
  await expect(page).toHaveURL(route);
  await expect(page.getByText("Standard motion")).toHaveCount(3);
  const dark = page.locator('[data-instance="rail-dark"]');
  const next = dark.getByRole("button", { name: "Next stop" });
  await next.press("Enter");
  await expect(dark.getByRole("status")).toContainText("Nagoya");
  await expect.poll(() => markerOffset(dark)).toBeLessThan(2);
  await expect(page.getByRole("status").filter({ hasText: "Tokyo" })).toHaveCount(2);
  await next.press("Space");
  await expect(dark.getByRole("status")).toContainText("Kyoto");
  await expect.poll(() => markerOffset(dark)).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
  await dark.getByRole("button", { name: "Restart" }).press("Enter");
  await expect(dark.getByRole("status")).toContainText("Tokyo");
  await expect.poll(() => markerOffset(dark)).toBeLessThan(2);
});

test("a live reduced-motion change moves the next marker without travel", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(route);
  await expect(page.getByText("Standard motion")).toHaveCount(3);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.getByText("Reduced motion")).toHaveCount(3);
  const light = page.locator('[data-instance="rail-light"]');
  await light.getByRole("button", { name: "Next stop" }).click();
  await expect(light.getByRole("status")).toContainText("Nagoya");
  await page.evaluate(() => new Promise<void>(resolve => {
    requestAnimationFrame(() => { requestAnimationFrame(() => { resolve(); }); });
  }));
  expect(await markerOffset(light)).toBeLessThan(2);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.getByText("Standard motion")).toHaveCount(3);
  await expect(light.getByRole("status")).toContainText("Nagoya");
});
