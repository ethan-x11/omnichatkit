import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const route = "/v2-ui-lab/markdown";
const view = '[data-slot="oc-markdown-view"]';

test.describe("server-rendered Markdown", () => {
  test.use({ javaScriptEnabled: false });

  test("GFM content is available in all themes before hydration", async ({ page }) => {
    await page.goto(route);
    await expect(page.getByRole("button", { name: "Replay" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Source", exact: true })).toBeDisabled();
    for (const name of ["Light", "Dark", "High contrast"]) {
      const region = page.getByRole("region", { name, exact: true });
      await expect(region.getByRole("heading", { name: "A morning in Kyoto" })).toBeVisible();
      await expect(region.getByRole("cell", { name: "11:08" })).toBeVisible();
      await expect(region.getByRole("checkbox", { name: "Reserve seat 12A" })).toBeChecked();
      await expect(region.getByRole("link", { name: "station map" })).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});

test("source edits remove active HTML and unsafe URLs in every theme", async ({ page }) => {
  await page.goto("/v2-ui-lab");
  await page.getByRole("link", { name: "Markdown" }).click();
  await expect(page).toHaveURL(route);
  await page.getByRole("button", { name: "Source", exact: true }).click();
  const source = page.getByRole("textbox", { name: "Markdown source" });
  await source.fill("[Safe](https://example.org/) [Blocked](javascript:test) ![alt](data:text/html,x)\n\n<script>throw Error()</script>");
  const views = page.locator(view);
  await expect(views.getByRole("link")).toHaveCount(3);
  await expect(views.locator("img, script")).toHaveCount(0);
  for (const message of await views.all()) {
    await expect(message).toHaveText("Safe Blocked alt");
    await expect(message.getByRole("link", { name: "Safe" })).toHaveAttribute("href", "https://example.org/");
  }
  await source.fill("");
  await expect(page.getByRole("button", { name: "Replay" })).toBeDisabled();
  await page.getByRole("button", { name: "Reset sample" }).click();
  await expect(views.getByRole("table")).toHaveCount(3);
});

test("replay streams the sample and Finish restores the complete document", async ({ page }) => {
  await page.goto(route);
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.locator(view + '[aria-busy="true"]')).toHaveCount(3);
  await expect(page.locator(view).first()).toContainText("Kyoto");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(view + '[aria-busy="false"]')).toHaveCount(3);
  await expect(page.getByRole("checkbox")).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
});
