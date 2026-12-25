import { expect, type Page } from "@playwright/test";

export const displays = ["embedded", "floating", "drawer", "sheet", "inline-drawer", "inline-sheet"] as const;
export const themes = ["light", "dark", "high-contrast"] as const;

export async function openStory(page: Page, args: Record<string, string>, story = "layouts") {
  // Durations such as "Thought for 0.3s" read this clock. Animation timers keep running.
  await page.clock.setFixedTime("2026-12-24T08:40:00Z");
  const query = Object.entries(args).map(pair => pair.join(":")).join(";");
  await page.goto("/iframe.html?id=chat-omnichat--" + story + "&viewMode=story&args=" + query);
  await expect(page.locator("[data-omnichat-root]")).toBeVisible();
}

export async function openPanel(page: Page) {
  await page.getByRole("button", { name: "Open Rail assistant" }).click();
  await expect(page.getByRole("dialog", { name: "Rail assistant" })).toBeVisible();
}

export async function converse(page: Page) {
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  await message.fill("Trains to Bay Point");
  await message.press("Enter");
  await expect(page.getByRole("button", { name: "Save trip" })).toBeVisible();
  // Markdown loads on demand and shows its source until then.
  await expect(page.getByRole("columnheader", { name: "Departs" })).toBeVisible();
  // The pointer and focus ring are not part of the layout under test.
  await message.blur();
  await page.mouse.move(0, 0);
}
