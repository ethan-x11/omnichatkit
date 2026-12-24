import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the local A2UI package diagnoses invalid envelopes and clears stale errors", async ({ page }) => {
  await page.goto("/v1-smoke");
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

test("catalog checks stay offline and literal keys decode without changing the wire data", async ({ page }) => {
  const requests: string[] = [];
  await page.route("https://example.org/**", async route => {
    requests.push(route.request().url());
    await route.abort();
  });
  await page.goto("/v1-smoke");
  const panel = page.getByRole("region", { name: "A2UI validation" });
  const result = panel.getByRole("status");
  await panel.getByRole("button", { name: "Unicode names" }).click();
  await expect(result).toHaveText("Accepted");
  await expect(panel.locator("pre")).toContainText("都市");
  await panel.getByRole("button", { name: "Invalid name" }).click();
  await expect(result).toContainText("/updateComponents/components/0/component");
  await expect(panel).toContainText("must be a Unicode identifier");
  await panel.getByRole("button", { name: "External reference" }).click();
  await expect(result).toContainText("Rejected");
  await expect(result).toContainText("/1.0/inlineCatalogs/0/components/Trip/$ref");
  await panel.getByRole("button", { name: "Literal keys" }).click();
  await expect(result).toHaveText("Accepted");
  await expect(panel.locator("pre")).toHaveText([
    /"@@path"[\s\S]*"@@call"/, /"@path"[\s\S]*"@call"/,
  ]);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("section[aria-labelledby=validation-title]").analyze()).violations).toEqual([]);
  expect(requests).toEqual([]);
});
