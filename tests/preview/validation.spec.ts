import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the local A2UI package diagnoses invalid envelopes and clears stale errors", async ({ page }) => {
  await page.goto("/v2-smoke");
  const panel = page.getByRole("region", { name: "A2UI validation" });
  const result = panel.getByRole("status");
  await expect(result).toHaveText("Accepted");
  for (const [name, path] of [
    ["Missing value", "/updateDataModel"],
    ["Legacy theme", "/createSurface"],
    ["Duplicate mixin", "/updateComponents/components/0/@weight"],
    ["Unknown key", "/createSurface/components/0/text/@typo"],
  ] as const) {
    await panel.getByRole("button", { name }).click();
    await expect(result).toContainText("Rejected");
    await expect(result).toContainText(path);
    await expect(panel.locator("p").last()).toContainText("must");
  }
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=validation-title]").analyze()).violations).toEqual([]);
  await panel.getByRole("button", { name: "Delete value" }).click();
  await expect(result).toHaveText("Accepted");
  await expect(panel.locator("pre")).toContainText('"value": null');
});
