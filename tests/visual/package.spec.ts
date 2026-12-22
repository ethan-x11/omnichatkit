import { expect, test } from "@playwright/test";

test("Storybook renders the package entries and fits the viewport", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/iframe.html?id=foundations-package--smoke&viewMode=story");
  const path = page.getByRole("status");
  await expect(path).toHaveText("omnichatkit/core");
  await page.getByRole("radio", { name: "A2UI" }).check();
  await expect(path).toHaveText("omnichatkit/a2ui");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "UI", exact: true })).toBeChecked();
  await expect(path).toHaveText("omnichatkit/ui");
  await page.getByRole("radio", { name: "Catalog" }).check();
  await expect(path).toHaveText("omnichatkit/a2ui/catalog-basic");
  await expect(path).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
