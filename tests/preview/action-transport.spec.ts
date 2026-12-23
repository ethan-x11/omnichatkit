import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("a catalog action sends resolved values through AG-UI and displays the resulting surface update", async ({ page }) => {
  await page.goto("/v2-a2ui-lab");
  const trip = page.getByRole("region", { name: "Departure board" });
  const send = trip.getByRole("button", { name: "Check platform" });
  await expect(trip).toContainText("Basic Catalog");
  await expect(trip).toContainText("Awaiting platform");
  await expect(send).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const request = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/v2-smoke/ag-ui"));
  await send.press("Enter");
  const body: unknown = (await request).postDataJSON();
  expect(body).toEqual({
    envelope: { version: "1.0", action: {
      name: "checkPlatform", surfaceId: "trip", sourceComponentId: "root",
      userMessage: "Which platform for the Alpine Express?", context: { train: "Alpine Express", departure: "08:40" },
      timestamp: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u),
    } },
    metadata: { a2uiRendererCapabilities: { "1.0": { supportedCatalogIds: [expect.stringContaining("/basic/")] } } },
  });
  await expect(trip.getByText("Platform 4")).toBeVisible();
  await expect(send).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("a failed action leaves the model intact and allows a manual retry", async ({ page }) => {
  await page.route("**/v2-smoke/ag-ui", route => route.fulfill({ status: 400 }), { times: 1 });
  await page.goto("/v2-a2ui-lab");
  const send = page.getByRole("button", { name: "Check platform" });
  await send.click();
  await expect(page.getByText("Action failed. Try again.")).toBeVisible();
  await expect(page.getByText("Awaiting platform")).toBeVisible();
  await send.click();
  await expect(page.getByText("Platform 4")).toBeVisible();
  await expect(page.getByText("Action failed. Try again.")).toHaveCount(0);
});
