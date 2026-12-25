import { expect, test, type Page } from "@playwright/test";
import { converse, openPanel, openStory, themes } from "./chat";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const sidebar = (page: Page) => page.locator('[data-slot="oc-session-manager"][data-variant="sidebar"]');
const settled = async (page: Page) => {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  await page.mouse.move(0, 0);
};

/** Saves one chat for each number and leaves the last one open. */
async function save(page: Page, count: number) {
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  for (let turn = 1; turn <= count; turn++) {
    if (turn > 1) await button(page, "New chat").click();
    await message.fill("Trip number " + String(turn));
    await message.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Departs" })).toBeVisible();
    await expect(button(page, "Stop")).toHaveCount(0);
  }
}

test.beforeEach(({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 768, "Smaller chats keep the header icons.");
});

for (const theme of themes) test(`the ${theme} strip and search match their baselines`, async ({ page }) => {
  await openStory(page, { theme }, "branded");
  await converse(page);
  const conversation = page.locator('[data-slot="oc-viewport"]');
  const top = (await conversation.boundingBox())?.y;
  await button(page, "Sessions").click();
  await settled(page);
  expect((await conversation.boundingBox())?.y).toBe(top);
  await expect(page).toHaveScreenshot(`sidebar-strip-${theme}.png`);

  await button(page, "Search sessions").click();
  await expect(page.getByRole("searchbox", { name: "Search sessions" })).toBeFocused();
  await button(page, "Trains to Bay Point").hover();
  await expect(page).toHaveScreenshot(`sidebar-search-${theme}.png`);
});

test("a long list scrolls inside the sidebar and keeps the search in view", async ({ page }) => {
  await openStory(page, {}, "branded");
  await save(page, 20);
  await button(page, "Search sessions").click();
  const search = page.getByRole("searchbox", { name: "Search sessions" });
  await expect(search).toBeFocused();
  const last = page.locator('[data-slot="oc-session-title"]').last();
  await expect(last).not.toBeInViewport();
  await page.getByRole("group", { name: "Session list" }).hover();
  await page.mouse.wheel(0, 5000);
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(button(page, "New chat")).toBeInViewport({ ratio: 1 });
  expect(await sidebar(page).evaluate(node => [node.scrollHeight - node.clientHeight, node.scrollWidth - node.clientWidth])).toEqual([0, 0]);
});

test("a low docked chat scrolls the whole sidebar and strip", async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 768, height: 420 });
  await openStory(page, { display: "inline-drawer" }, "branded");
  await openPanel(page);
  await save(page, 6);
  await sidebar(page).hover();
  await page.mouse.wheel(0, 2000);
  const row = button(page, "Trip number 1");
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(row).toHaveAttribute("aria-current", "true");
  await button(page, "Sessions").click();
  await button(page, "Search sessions").scrollIntoViewIfNeeded();
  await expect(button(page, "Search sessions")).toBeInViewport({ ratio: 1 });
  expect(await sidebar(page).evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
});

test("a docked canvas sits beside the chat, under the header", async ({ page }) => {
  await openStory(page, { a2uiCanvasMode: "docked" }, "branded");
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Trains to Bay Point");
  await page.keyboard.press("Enter");
  const canvas = page.locator('[data-slot-canvas="docked"]');
  await expect(canvas.locator('[data-a2ui="Card"]')).toHaveCount(1);
  await expect(page.getByRole("columnheader", { name: "Departs" })).toBeVisible();
  await settled(page);
  await expect(page).toHaveScreenshot("sidebar-docked.png");
});

test("host styles can restyle the sidebar", async ({ page }) => {
  await openStory(page, {}, "branded");
  await expect(sidebar(page)).toHaveCSS("width", "288px");
  await page.addStyleTag({ content: '[data-slot="oc-session-manager"][data-variant="sidebar"] { width: 240px; background: rgb(1 2 3); }' });
  await expect(sidebar(page)).toHaveCSS("width", "240px");
  await expect(sidebar(page)).toHaveCSS("background-color", "rgb(1, 2, 3)");
});
