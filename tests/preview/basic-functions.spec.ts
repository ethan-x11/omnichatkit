import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("Basic Catalog examples evaluate live and only open the approved local destination", async ({ page }) => {
  await page.goto("/v2-smoke");
  const panel = page.getByRole("region", { name: "Basic Catalog functions" });
  const picker = panel.getByRole("combobox");
  const args = panel.getByRole("textbox");
  const result = panel.getByRole("status");
  const run = panel.getByRole("button", { name: "Run function" });
  await expect(picker.locator("option")).toHaveCount(15);
  expect(await args.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
  await run.press("Enter");
  await expect(result).toContainText("1. Kyoto · $1,250.00");
  for (const [name, expected] of Object.entries({
    "@index": "1", required: '"valid": true', length: '"valid": true', numeric: '"valid": false',
    email: '"valid": true', formatCurrency: "¥1,250", formatNumber: "1,250.0",
    pluralize: "Passengers", and: "false", or: "true", not: "true",
  })) {
    await picker.selectOption(name);
    await run.click();
    await expect(result).toContainText(expected);
  }
  await picker.selectOption("formatDate");
  await run.click();
  await expect(result).toContainText("Tuesday, 6 January 2026");
  await picker.selectOption("regex");
  await run.click();
  await expect(result).toContainText('"valid": true');
  await args.fill('{"value":"abc","pattern":"(a+)+"}');
  await run.click();
  await expect(result).toContainText("Invalid or unsafe");
  await args.fill('{"value":"abc","pattern":"^a"}');
  await run.click();
  await expect(result).toContainText('"valid": true');
  await picker.selectOption("openUrl");
  const action = panel.getByRole("button", { name: "Open in new tab" });
  await args.fill('{"url":"https://example.org/"}');
  await action.click();
  await expect(result).toContainText("Navigation blocked");
  await args.fill('{"url":"/v2-ui-lab"}');
  const [tab] = await Promise.all([page.context().waitForEvent("page"), action.click()]);
  try {
    await tab.waitForURL("**/v2-ui-lab");
    expect(await tab.evaluate(() => window.opener === null && !document.referrer)).toBe(true);
  } finally {
    await tab.close();
  }
  await expect(result).toContainText("Opened UI lab");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=functions-title]").analyze()).violations).toEqual([]);
});
