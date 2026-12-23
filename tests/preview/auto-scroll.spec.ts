import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";

function bottomGap(feed: Locator) {
  return feed.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop);
}

test("new updates follow the bottom, preserve reading position and resume on jump", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/v2-ui-lab/motion");
  const light = page.getByRole("region", { name: "Light", exact: true });
  const feed = light.getByRole("region", { name: "Trip updates, light" });
  const jump = light.getByRole("button", { name: "Jump to latest" });
  const updates = feed.getByRole("listitem");
  await expect.poll(() => bottomGap(feed)).toBeLessThanOrEqual(1);
  await light.getByRole("button", { name: "Start stream" }).click();
  await expect.poll(() => updates.count()).toBeGreaterThan(7);
  await expect.poll(() => bottomGap(feed)).toBeLessThanOrEqual(1);
  await feed.hover();
  await page.mouse.wheel(0, -500);
  await expect(jump).toBeVisible();
  await expect(jump).toHaveCSS("animation-name", "oc-jump-in");
  const feedBottom = await feed.evaluate(el => el.getBoundingClientRect().bottom);
  expect(await jump.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(feedBottom);
  await expect.poll(() => feed.evaluate(el => el.scrollTop)).toBe(0);
  const count = await updates.count();
  await expect.poll(() => updates.count()).toBeGreaterThan(count);
  expect(await feed.evaluate(el => el.scrollTop)).toBe(0);
  await expect(page.getByRole("button", { name: "Jump to latest" })).toHaveCount(1);
  await jump.press("Enter");
  await expect(feed).toBeFocused();
  await expect(jump).toHaveCount(0);
  await expect.poll(() => bottomGap(feed)).toBeLessThanOrEqual(1);
  await light.getByRole("button", { name: "Pause" }).click();
  await expect(light.getByRole("button", { name: "Resume" })).toBeVisible();
});

test("reduced motion keeps the jump stationary and the running label accessible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/v2-ui-lab/motion");
  const dark = page.getByRole("region", { name: "Dark", exact: true });
  await expect(dark.getByText("Reduced motion")).toBeVisible();
  await dark.getByRole("button", { name: "Start stream" }).click();
  const status = dark.getByRole("status").filter({ hasText: "Running..." });
  await expect(status).toBeVisible();
  const indicator = () => status.evaluate(el => {
    const style = getComputedStyle(el, "::before");
    return [style.animationName, style.animationDuration];
  });
  await expect.poll(indicator).toEqual(["oc-running-pulse", "2s"]);
  const feed = dark.getByRole("region", { name: "Trip updates, dark" });
  await feed.press("Home");
  const jump = dark.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toHaveCSS("animation-name", "none");
  await dark.getByRole("button", { name: "None" }).click();
  await expect.poll(indicator).toEqual(["none", "0s"]);
  await expect(status).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
  await jump.click();
  await expect.poll(() => bottomGap(feed)).toBeLessThanOrEqual(1);
});
