import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("providers isolate middleware, stream results, themes and surface actions", async ({ page }) => {
  await page.goto("/v2-preview");
  const day = page.getByRole("region", { name: "Day service" });
  const night = page.getByRole("region", { name: "Night service" });
  await expect(day.locator("[data-theme]")).toHaveAttribute("data-theme", "light");
  await expect(night.locator("[data-theme]")).toHaveAttribute("data-theme", "dark");
  const requests: string[] = [];
  page.on("request", req => { if (req.method() === "POST") requests.push(req.url()); });
  await day.getByRole("button", { name: "Test blocked request" }).click();
  await expect(day).toContainText("Request blocked");
  expect(requests).toHaveLength(0);
  await day.getByRole("button", { name: "Load journey" }).press("Enter");
  await expect(day).toContainText("Your train to Kyoto leaves at 09:00.");
  await day.getByRole("button", { name: "Check platform" }).click();
  await expect(day).toContainText("Platform 4");
  await expect(day.getByLabel("Middleware counts")).toHaveText(/Sends2Chunks[1-9]\d*Tools1Actions1Errors1/u);
  await expect(night.getByLabel("Middleware counts")).toHaveText("Sends0Chunks0Tools0Actions0Errors0");
  await night.getByRole("button", { name: "Load journey" }).click();
  await expect(night.getByRole("button", { name: "Check platform" })).toBeEnabled();
  await expect(night).not.toContainText("Platform 4");
  await expect(day).toContainText("Platform 4");
  expect(requests).toHaveLength(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
