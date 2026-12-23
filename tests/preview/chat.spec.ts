import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const route = "/v2-preview/chat";

test("review, branch, edit and interrupt a streaming reply", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => { errors.push(error.message); });
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const messages = page.getByRole("region", { name: "Messages" });
  await button("Thought for 4.2s").click();
  await expect(button("Thought for 4.2s")).toHaveAttribute("aria-expanded", "true");
  await expect(messages).toContainText("Compared three sample departures");
  await button("Next branch").press("Enter");
  await expect(messages).toContainText("2 / 2");
  await expect(messages).toContainText("later departure");
  await button("Previous branch").click();
  await button("Regenerate").click();
  await expect(messages).toContainText("3 / 3");
  await expect(button("Edit")).toBeDisabled();
  await button("Stop").click();
  await button("Edit").click();
  const editor = page.getByLabel("Edit message");
  await editor.fill("Earlier departure?");
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  await button("Edit").click();
  await editor.fill("Later train?");
  await button("Save and send").click();
  await expect(messages).toContainText("carriage 4");
  await expect(messages).toContainText("Later train?");
  await button("Previous branch").click();
  await expect(messages).toContainText("fastest train");
  await expect(messages).toContainText("3 / 3");
  expect(errors).toEqual([]);
});

test("changing modalities rechecks files before send and Enter submits a multiline draft", async ({ page }) => {
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const message = page.getByRole("textbox", { name: "Message" });
  await page.locator("input[type=file]").setInputFiles({
    name: "map.png", mimeType: "image/png", buffer: Buffer.from("sample"),
  });
  await expect(button("Remove map.png")).toBeVisible();
  await button("Text only").click();
  await expect(button("Attach files")).toBeDisabled();
  await expect(button("Send")).toBeDisabled();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Remove unsupported");
  await button("Remove map.png").click();
  await expect(alert).toHaveCount(0);
  await message.fill("Train");
  await message.press("Shift+Enter");
  await message.pressSequentially("times");
  await expect(message).toHaveValue("Train\ntimes");
  await message.press("Enter");
  await expect(message).toHaveValue("");
  await expect(page.getByRole("region", { name: "Messages" })).toContainText("carriage 4");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("a measured 500-message conversation follows the latest reply and allows reading older turns", async ({ page }) => {
  await page.goto(route);
  await page.getByRole("button", { name: "500 messages" }).click();
  const viewport = page.getByRole("region", { name: "Messages" });
  const latest = viewport.getByText(/^Message 500 ·/);
  await expect(latest).toBeInViewport();
  await expect.poll(() => viewport.getByRole("article").count()).toBeLessThan(24);
  await viewport.focus();
  await viewport.press("Home");
  await expect(viewport.getByText(/^Message 1 ·/)).toBeInViewport();
  await expect(latest).toHaveCount(0);
  await page.getByRole("button", { name: "Jump to latest" }).click();
  await expect(latest).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
