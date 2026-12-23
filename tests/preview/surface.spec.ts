import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("each surface counts only subscriptions related to its own edits", async ({ page }) => {
  await page.goto("/v2-smoke");
  const panel = page.getByRole("region", { name: "Surface subscriptions" });
  const a = panel.getByRole("group", { name: "Surface A" });
  const b = panel.getByRole("group", { name: "Surface B" });
  await expect(a.locator("dt")).toHaveText(["/", "/trip", "/trip/city", "/trip/day"]);
  const changeCity = a.getByRole("button", { name: "Change city" });
  await expect(changeCity).toBeEnabled();
  await changeCity.press("Enter");
  await expect(a.locator("dd")).toHaveText(["1", "1", "1", "0"]);
  await expect(a).toContainText("Osaka · Day 1");
  await expect(b).toContainText("Kyoto · Day 1");
  await expect(b.locator("dd")).toHaveText(["0", "0", "0", "0"]);
  await b.getByRole("button", { name: "Replace trip" }).click();
  await expect(b.locator("dd")).toHaveText(["1", "1", "1", "1"]);
  await expect(b).toContainText("Osaka · Day 2");
  await expect(a.locator("dd")).toHaveText(["1", "1", "1", "0"]);
  await a.getByRole("button", { name: "Replace trip" }).click();
  await expect(a.locator("dd")).toHaveText(["2", "2", "2", "1"]);
  await expect(a).toContainText("Kyoto · Day 2");
  await expect(b.locator("dd")).toHaveText(["1", "1", "1", "1"]);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=surface-title]").analyze()).violations).toEqual([]);
});

test.describe("before hydration", () => {
  test.use({ javaScriptEnabled: false });

  test("surface edits are disabled until subscriptions are installed", async ({ page }) => {
    await page.goto("/v2-smoke");
    const surface = page.getByRole("group", { name: "Surface A" });
    await expect(surface.getByRole("button", { name: "Change city" })).toBeDisabled({ timeout: 1000 });
    await expect(surface.getByRole("button", { name: "Replace trip" })).toBeDisabled({ timeout: 1000 });
  });
});
