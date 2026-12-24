import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";

const route = "/v1-ui-lab/motion";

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
  await page.goto("/v1-ui-lab");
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

test("presets are scoped and control the interruptible stop details panel", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(route);
  const trip = page.getByRole("region", { name: "Light", exact: true });
  const toggle = trip.getByRole("button", { name: "Stop details" });
  const panel = trip.locator('[data-slot="oc-motion-accordion"]');
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toHaveCSS("grid-template-rows", "0px");
  await expect(panel).toHaveCSS("transition-property", "grid-template-rows, opacity");
  await toggle.press("Enter");
  await toggle.press("Space");
  await toggle.press("Enter");
  await expect(panel).toHaveCSS("opacity", "1");
  await expect(panel).toContainText("platform 6");
  await expect(toggle).toBeFocused();
  await trip.getByRole("button", { name: "Snappy" }).click();
  await expect(page.getByRole("button", { name: "Fluid", pressed: true })).toHaveCount(2);
  await expect(panel).toHaveCSS("transition-duration", "0.22s, 0.22s");
  await trip.getByRole("button", { name: "Minimal" }).click();
  await expect(panel).toHaveCSS("transition-property", "opacity");
  await expect(panel).toHaveCSS("transition-duration", "0.12s");
  await trip.getByRole("button", { name: "None" }).click();
  await expect(panel).toHaveCSS("transition-property", "none");
  await toggle.click();
  await expect(panel).toHaveAttribute("inert", "");
  await expect(panel).toHaveCSS("grid-template-rows", "0px");
  await trip.getByRole("button", { name: "Next stop" }).click();
  await expect.poll(() => markerOffset(trip)).toBeLessThan(2);
  await toggle.click();
  await expect(panel).toContainText("31 minutes");
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
});
