import { expect, test, type Page } from "@playwright/test";
import { converse, openStory, themes } from "./chat";

const slot = (page: Page, name: string) => page.locator(`[data-slot="${name}"]`);
const box = async (page: Page, selector: string) => page.locator(selector).evaluate(node => {
  const { left, top, right, bottom } = node.getBoundingClientRect();
  return { left, top, right, bottom };
});

for (const container of ["block", "row", "column", "grid"]) test(`a chat fills its ${container} container, empty and long`, async ({ page }) => {
  await openStory(page, { container }, "fill");
  const outer = await box(page, `.visual-fill .${container}`);
  const fills = async () => {
    const chat = await box(page, '[data-slot="oc-chat-manager"]');
    // The container has a border of 1 px. Anything else beside the chat is the page's own content.
    expect(chat.bottom).toBeCloseTo(outer.bottom - 1, 0);
    expect(chat.right).toBeCloseTo(outer.right - 1, 0);
    if (container === "block") expect(chat.top).toBeCloseTo(outer.top + 1, 0);
    await expect(slot(page, "oc-disclaimer")).toBeInViewport({ ratio: 1 });
    await expect(slot(page, "oc-composer")).toBeInViewport({ ratio: 1 });
    expect(await page.locator(`.visual-fill .${container}`).evaluate(node => [
      node.scrollHeight - node.clientHeight, node.scrollWidth - node.clientWidth])).toEqual([0, 0]);
    return chat;
  };
  const empty = await fills();
  for (let turn = 0; turn < 3; turn++) {
    const message = page.getByRole("textbox", { name: "Message", exact: true });
    await message.fill("Trains to Bay Point");
    await message.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Departs" })).toHaveCount(turn + 1);
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
  }
  expect(await fills()).toEqual(empty);
  // Only the messages scroll.
  const { content, visible } = await slot(page, "oc-viewport").evaluate(node => ({ content: node.scrollHeight, visible: node.clientHeight }));
  expect(content).toBeGreaterThan(visible);
});

for (const theme of themes) test(`a filled container matches its ${theme} baseline`, async ({ page }) => {
  await openStory(page, { theme }, "fill");
  await converse(page);
  await expect(page).toHaveScreenshot(`fill-${theme}.png`);
});
