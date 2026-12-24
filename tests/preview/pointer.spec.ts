import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("trip edits respect pointer escapes and failed writes preserve the displayed model", async ({ page }) => {
  await page.goto("/v1-smoke");
  const panel = page.getByRole("region", { name: "A2UI data model" });
  const result = panel.getByRole("status");
  const json = panel.locator("pre");
  const button = (name: string) => panel.getByRole("button", { name });
  await expect(result).toContainText("/trip/city~1name → Kyoto");
  const initial = await json.innerText();
  await button("Write city").press("Enter");
  await expect(result).toContainText("/trip/city~1name → Osaka");
  await expect(json).toContainText('"city/name": "Osaka"');
  await button("Delete first stop").click();
  await expect(json).not.toContainText("Nara");
  await expect(json).toContainText("Kobe");
  const edited = await json.innerText();
  for (const [name, error] of [["Unsafe path", "Unsafe data model key"], ["Depth limit", "maxDepth"]] as const) {
    await button(name).click();
    await expect(result).toContainText("Rejected");
    await expect(result).toContainText(error);
    await expect(json).toHaveText(edited);
  }
  await button("Reset root").click();
  await expect(json).toHaveText("{}");
  await expect(result).toContainText("Missing");
  await button("Restore trip").click();
  await expect(json).toHaveText(initial);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=pointer-title]").analyze()).violations).toEqual([]);
});
