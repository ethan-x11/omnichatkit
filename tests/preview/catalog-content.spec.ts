import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("Basic Catalog media loads locally, plays and rejects unsafe sources", async ({ page }) => {
  await page.goto("/v1-a2ui-lab");
  await expect(page.getByRole("heading", { name: "The Alpine Express", level: 2 })).toBeVisible();
  const image = page.getByRole("img", { name: "Train over a mountain lake" });
  await expect(image).toHaveCSS("opacity", "1");
  await expect(page.locator('[data-slot="oc-skeleton"]')).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Call the station" })).toBeVisible();
  await page.getByLabel("Image fit").selectOption("scaleDown");
  await expect(image).toHaveCSS("object-fit", "scale-down");
  await page.getByLabel("Variant").selectOption("avatar");
  await expect(image).toHaveCSS("width", "48px");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(image).toHaveCSS("transition-duration", "0s");
  await expect(page.locator("video")).toHaveAttribute("poster", "/catalog/dusk.png");
  for (const type of ["video", "audio"]) {
    const player = page.locator(type);
    await player.evaluate(async (el: HTMLMediaElement) => {
      el.muted = true;
      await el.play();
    });
    await expect.poll(() => player.evaluate((el: HTMLMediaElement) => el.currentTime)).toBeGreaterThan(0);
    await player.evaluate((el: HTMLMediaElement) => { el.pause(); });
  }
  await page.getByRole("button", { name: "Test blocked URLs" }).press("Enter");
  await expect(page.locator("img,video,audio")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Unsafe sources blocked");
  await page.getByRole("button", { name: "Restore media" }).click();
  await expect(image).toHaveCSS("opacity", "1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
