import { expect, test } from "@playwright/test";
import { converse, displays, openPanel, openStory, themes } from "./chat";

for (const display of displays) for (const theme of themes) {
  test(`${display} matches its ${theme} baseline`, async ({ page }) => {
    await openStory(page, { display, theme });
    if (display !== "embedded") await openPanel(page);
    await converse(page);
    await expect(page).toHaveScreenshot(`${display}-${theme}.png`);
  });
}

test("the docked pane follows the newest surface until the reader scrolls", async ({ page }) => {
  await openStory(page, { a2uiCanvasMode: "docked" });
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  const canvas = page.getByRole("tab", { name: "Canvas" });
  // Narrow layouts keep the pane in a closed tab at first, where a lookup by role would skip it.
  const pane = page.locator('[data-slot-canvas="docked"]');
  const tickets = pane.locator('[data-a2ui="Card"]');
  async function ask(turn: number) {
    await message.fill("Trip " + String(turn));
    await message.press("Enter");
    await expect(tickets).toHaveCount(turn);
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
  }
  for (let turn = 1; turn <= 6; turn++) await ask(turn);
  const narrow = await canvas.isVisible();
  if (narrow) await canvas.click();
  await expect(tickets.last()).toBeInViewport({ ratio: 1 });
  await expect(tickets.first()).not.toBeInViewport();
  await pane.hover();
  await page.mouse.wheel(0, -5000);
  await expect(tickets.first()).toBeInViewport({ ratio: 1 });
  await expect(tickets.last()).not.toBeInViewport();
  if (narrow) return;
  await ask(7);
  await expect(tickets.last()).toBeInViewport({ ratio: 1 });
});
