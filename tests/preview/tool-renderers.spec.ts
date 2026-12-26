import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("tool renderer priority, slots, defaults and failure recovery", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => { errors.push(error.message); });
  await page.goto("/v1-preview/tools");
  const choose = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await choose("Custom renderers");
  const panel = page.getByRole("region", { name: "Renderer priority" });
  const match = panel.getByLabel("Selected renderer");
  await expect(match).toHaveText("renderToolCall");
  for (const [name, rule] of [["Exact", "rail:city:fare"], ["Prefix", "rail:city:*"], ["Wildcard", "*"]] as const) {
    await choose(name);
    await expect(match).toHaveText(rule);
  }
  await choose("Slots");
  const header = panel.getByRole("button", { name: /Find fares/ });
  await expect(header).toContainText("Fare confirmed");
  await expect(panel.getByText("Central to Harbour")).toBeVisible();
  await expect(panel.getByText("$32")).toBeVisible();
  await choose("Defaults");
  await expect(header).toHaveAttribute("aria-expanded", "false");
  await header.press("Space");
  await expect(header).not.toContainText("340 ms");
  await expect(panel.getByText("Arguments")).toHaveCount(0);
  await expect(panel.getByRole("region", { name: "Result" })).toContainText("$32");
  await choose("Fail renderer");
  await expect(header).toContainText("Complete");
  await expect(header).toContainText("340 ms");
  await expect(panel.getByRole("region", { name: "Arguments" })).toContainText("Central");
  await expect(panel.getByRole("status")).toHaveText("1 error recorded");
  await expect(panel).not.toContainText("Simulated failure");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await choose("Headless");
  await expect(match).toHaveText("renderToolCall");
  await expect(panel.getByRole("status")).toHaveText("1 error recorded");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
