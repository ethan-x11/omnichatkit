import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("standalone chat keeps sessions and replies across theme and session changes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/v2-preview/chat");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Standalone").click();
  const showSessions = async () => {
    if (!await button("New chat").isVisible()) await button("Sessions").click();
    await expect(button("New chat")).toBeVisible();
  };
  const input = page.getByLabel("Message", { exact: true });
  await expect(button("Travel guide Medium")).toBeVisible();
  await input.fill("First trip");
  await button("Send").click();
  const reply = page.getByRole("article", { name: "Assistant" });
  await expect(reply).toContainText("carriage 4");
  await button("Dark theme").click();
  await expect(reply).toContainText("carriage 4");
  await showSessions();
  await button("New chat").click();
  await expect(page.getByText("Where are you headed?")).toBeVisible();
  await expect(reply).toHaveCount(0);
  await showSessions();
  await button("First trip").click();
  await expect(reply).toContainText("carriage 4");
  await expect(input).toBeEditable();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(issue => issue.id)).toEqual([]);
  expect(errors).toEqual([]);
});
