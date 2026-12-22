import { expect, test } from "@playwright/test";

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the server renders the universal imports", async ({ page }) => {
    const response = await page.goto("/v2-smoke");
    expect(response?.status()).toBe(200);
    const server = page.getByRole("region", { name: "Server component" });
    await expect(server.locator("code")).toHaveText([
      "omnichatkit/core", "omnichatkit/a2ui", "omnichatkit/server",
    ]);
    await expect(page.getByRole("button", { name: "Test interaction" })).toBeDisabled();
    await expect(page.getByRole("status")).toHaveText("Waiting for JavaScript");
  });
});

test("the client imports hydrate and the package stylesheet loads", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  const response = await page.goto("/v2-smoke");
  expect(response?.status()).toBe(200);
  const client = page.getByRole("region", { name: "Client component" });
  await expect(client.locator("code")).toHaveText([
    "omnichatkit", "omnichatkit/ui", "omnichatkit/motion", "omnichatkit/styles.css",
  ]);
  expect(await page.evaluate(() => Array.from(document.styleSheets).some(sheet =>
    Array.from(sheet.cssRules).some(rule => /^@layer omnichat\b/.test(rule.cssText)),
  ))).toBe(true);
  const button = page.getByRole("button", { name: "Test interaction" });
  await expect(button).toBeEnabled();
  await expect(page.getByRole("status")).toHaveText("Ready to test");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("1 interaction confirmed");
  await button.click();
  await expect(page.getByRole("status")).toHaveText("2 interactions confirmed");
  const first = page.getByRole("group", { name: "Store A" });
  const second = page.getByRole("group", { name: "Store B" });
  await first.getByRole("button", { name: "Add session" }).click();
  await expect(first).toContainText("1 session");
  await expect(second).toContainText("0 sessions");
  await second.getByRole("button", { name: "Add session" }).click();
  await second.getByRole("button", { name: "Add session" }).click();
  await expect(first).toContainText("1 session");
  await expect(second).toContainText("2 sessions");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Package explorer" }).click();
  await expect(page.getByRole("heading", { name: "Package explorer" })).toBeVisible();
  expect(errors).toEqual([]);
});
