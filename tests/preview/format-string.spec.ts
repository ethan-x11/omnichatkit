import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("format templates show parsed calls, escapes and recoverable syntax errors", async ({ page }) => {
  await page.goto("/v2-smoke");
  const panel = page.getByRole("region", { name: "Format string parser" });
  const input = panel.getByRole("textbox", { name: "Format template" });
  const status = panel.getByRole("status");
  const output = panel.locator("pre");
  await expect(status).toHaveText("2 expressions");
  await expect(output).toContainText('"/traveller/name"');
  await panel.getByRole("button", { name: "Nested call" }).press("Enter");
  await expect(output).toContainText('"@call": "currency"');
  await expect(output).toContainText('"@call": "round"');
  await expect(output).toContainText('"@path": "item/fare"');
  await panel.getByRole("button", { name: "Escaped text" }).click();
  await expect(status).toHaveText("1 expression");
  await expect(output).toContainText("Show ${city} next to");
  await panel.getByRole("button", { name: "Invalid input" }).click();
  await expect(status).toHaveText(/Invalid expression at \d+/);
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(output).toHaveCount(0);
  await input.fill("Fare: ${round(value: 4.5)}");
  await expect(input).toHaveAttribute("aria-invalid", "false");
  await expect(output).toContainText('"value": 4.5');
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=format-title]").analyze()).violations).toEqual([]);
});
