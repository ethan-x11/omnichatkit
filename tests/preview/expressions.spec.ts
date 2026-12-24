import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("ticket expressions resolve template rows and recover from an errored check", async ({ page }) => {
  await page.goto("/v1-smoke");
  const panel = page.getByRole("region", { name: "A2UI expressions" });
  await expect(panel).toContainText("Kyoto · Available");
  await expect(panel.locator("dd")).toHaveText(["45 USD", "Rail, Bus", "“TRUE”", "true"]);
  await panel.getByRole("button", { name: "Osaka" }).press("Enter");
  await expect(panel).toContainText("Osaka · Sold out");
  await expect(panel.locator("code")).toHaveText("/tickets/1");
  await expect(panel.locator("dd")).toHaveText(["32 USD", "Rail", "“false”", "false"]);
  await panel.getByRole("button", { name: "Nara" }).click();
  await expect(panel).toContainText("Nara · Ticket service offline");
  await expect(panel.locator("code")).toHaveText("EXPRESSION_ERROR");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=expression-title]").analyze()).violations).toEqual([]);
  await panel.getByRole("button", { name: "Kyoto" }).click();
  await expect(panel).toContainText("Kyoto · Available");
  await expect(panel.locator("code")).toHaveText("/tickets/0");
});
