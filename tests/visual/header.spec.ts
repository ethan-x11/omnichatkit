import { expect, test, type Page } from "@playwright/test";
import { converse, displays, openPanel, openStory, themes } from "./chat";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const list = (page: Page) => page.getByRole("dialog", { name: "Sessions" });
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 768;

/** The box of the element that the browser shows above everything else, or of the panel. */
async function fillsWindow(page: Page, selector: string) {
  await expect.poll(() => page.locator(selector).evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width: innerWidth - width, height: innerHeight - height };
  })).toEqual({ x: 0, y: 0, width: 0, height: 0 });
}

for (const display of displays) test(`${display} fills the window and returns without losing its state`, async ({ page }) => {
  // The page around an embedded chat clips, moves and scrolls it.
  await openStory(page, { display }, display === "embedded" ? "clipped" : "branded");
  if (display !== "embedded") await openPanel(page);
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  // One turn fits a full window, which then has no scroll position of its own.
  const turns = display === "embedded" ? 1 : 2;
  for (let turn = 1; turn <= turns; turn++) {
    await message.fill("Trip " + String(turn));
    await message.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Departs" })).toHaveCount(turn);
    await expect(button(page, "Stop")).toHaveCount(0);
  }
  await message.fill("Half a question");
  const selector = display === "embedded" ? '[data-slot="oc-omni-chat"]' : '[data-slot="oc-layout-panel"]';
  if (display === "floating" && !wide(page)) {
    await fillsWindow(page, selector);
    await expect(button(page, "Full screen")).toHaveCount(0);
    return;
  }
  if (["sheet", "inline-sheet"].includes(display) && !wide(page)) {
    await fillsWindow(page, selector);
    await expect(button(page, "Full screen")).toBeHidden();
    return;
  }
  const viewport = page.locator('[data-slot="oc-viewport"]');
  await viewport.hover();
  await page.mouse.wheel(0, turns * -150);
  // The wheel scrolls smoothly. Wait until it has covered the whole distance.
  await expect.poll(() => viewport.evaluate(node => Math.round(node.scrollHeight - node.clientHeight - node.scrollTop))).toBe(turns * 150);
  await page.evaluate(() => { scrollTo(0, 150); });
  const state = () => page.evaluate(() => ({
    page: scrollY, height: document.documentElement.scrollHeight, reading: document.querySelector('[data-slot="oc-viewport"]')?.scrollTop }));
  const before = await state();
  const place = await page.locator(selector).boundingBox();

  await button(page, "Full screen").click();
  await fillsWindow(page, selector);
  await expect(button(page, "Exit full screen")).toBeFocused();
  await expect(message).toHaveValue("Half a question");
  // Nothing of the host page can cover the header.
  await button(page, "Exit full screen").click({ trial: true });
  // A floating chat becomes wide enough for the sidebar only here.
  if (wide(page)) await expect(button(page, "Archived")).toBeVisible();

  await message.focus();
  await page.keyboard.press("Escape");
  await expect(button(page, "Full screen")).toBeVisible();
  await expect(message).toBeFocused();
  await expect(message).toHaveValue("Half a question");
  await expect.poll(() => page.locator(selector).boundingBox()).toEqual(place);
  expect(await state()).toEqual(before);
});

test("Tab stays inside an embedded chat that fills the window", async ({ page }) => {
  await openStory(page, {}, "clipped");
  await page.evaluate(() => {
    const link = Object.assign(document.createElement("a"), { href: "#", textContent: "Host link" });
    document.querySelector("main")?.append(link);
  });
  await button(page, "Full screen").click();
  for (let step = 0; step < 24; step++) {
    await page.keyboard.press(step < 12 ? "Tab" : "Shift+Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-slot="oc-omni-chat"]'))).toBe(true);
  }
});

for (const theme of themes) test(`the ${theme} history dropdown opens under its icon`, async ({ page }) => {
  await openStory(page, { display: "floating", theme }, "branded");
  await openPanel(page);
  await converse(page);
  const history = button(page, "Sessions");
  await history.click();
  await expect(list(page)).toBeFocused();
  const [icon, box] = [await history.boundingBox(), await list(page).boundingBox()];
  if (!icon || !box) throw new Error("Nothing to compare");
  expect(box.y).toBeGreaterThanOrEqual(icon.y + icon.height);
  expect(box.y - icon.y - icon.height).toBeLessThan(12);
  expect(box.x).toBeGreaterThanOrEqual(0);
  await expect(list(page)).toBeInViewport({ ratio: 1 });
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot(`history-dropdown-${theme}.png`);

  // Escape closes the row menu, then the dropdown, and leaves the panel open.
  await button(page, "Actions for Trains to Bay Point").click();
  await expect(button(page, "Rename")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button(page, "Rename")).toBeHidden();
  await expect(list(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list(page)).toBeHidden();
  await expect(history).toBeFocused();
  await expect(page.getByRole("dialog", { name: "Rail assistant" })).toBeVisible();

  await history.click();
  await page.getByRole("button", { name: "Trains to Bay Point", exact: true }).click();
  await expect(list(page)).toBeHidden();
  await button(page, "New chat").click();
  await expect(page.getByText("How can I help you?")).toBeVisible();
  await expect(button(page, "New chat")).toHaveAttribute("aria-disabled", "true");
});

test("a long list scrolls inside the dropdown while search stays in view", async ({ page }) => {
  await openStory(page, { display: "floating" }, "branded");
  await openPanel(page);
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  for (let turn = 1; turn <= 12; turn++) {
    await message.fill("Trip number " + String(turn));
    await message.press("Enter");
    await expect(page.getByRole("columnheader", { name: "Departs" })).toBeVisible();
    await expect(button(page, "Stop")).toHaveCount(0);
    await button(page, "New chat").click();
  }
  await button(page, "Sessions").click();
  const first = button(page, "Trip number 1");
  await first.scrollIntoViewIfNeeded();
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("searchbox", { name: "Search sessions" })).toBeInViewport({ ratio: 1 });
  await expect(list(page)).toBeInViewport({ ratio: 1 });
});

for (const theme of themes) test(`full screen and separate parts match their ${theme} baselines`, async ({ page }) => {
  await openStory(page, { theme, display: "drawer" }, "branded");
  await openPanel(page);
  await converse(page);
  await button(page, "Full screen").click();
  await button(page, "Exit full screen").blur();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot(`fullscreen-${theme}.png`);

  await openStory(page, { theme }, "parts");
  await converse(page);
  await expect(page).toHaveScreenshot(`parts-${theme}.png`);
  // The canvas shows the ticket, so the conversation leaves it out.
  await expect(page.getByRole("complementary", { name: "Tickets" }).getByRole("button", { name: "Save trip" })).toHaveCount(1);
  await expect(button(page, "Save trip")).toHaveCount(1);
});

test("a title alone leaves the icons beside Close", async ({ page }) => {
  await openStory(page, { display: "drawer" });
  await openPanel(page);
  const [full, close] = await Promise.all([button(page, "Full screen"), button(page, "Close Rail assistant")].map(item => item.boundingBox()));
  if (!full || !close) throw new Error("Nothing to compare");
  expect(close.x - full.x - full.width).toBeLessThan(12);
});

test("the icons stay square in a taller header of the host", async ({ page }) => {
  await openStory(page, {}, "parts");
  await page.locator(".visual-parts header").evaluate(header => { header.style.cssText = "display: flex; align-items: stretch; height: 6rem"; });
  for (const name of ["New chat", "Sessions"]) {
    expect(await button(page, name).boundingBox()).toMatchObject({ width: 40, height: 40 });
  }
});

test("a closed list gives its space to the chat", async ({ page }) => {
  const chat = page.getByRole("region", { name: "Conversation" });
  await openStory(page, {}, "parts");
  if (wide(page)) {
    await button(page, "Sessions").click();
    // Below 900 px this story stacks its parts.
    expect((await chat.boundingBox())?.x).toBe(0);
  }
  await expect(page.locator('[data-slot="oc-session-manager"]')).toHaveCSS("width", "0px");

  await openStory(page, { controls: "!false" }, "parts");
  if (wide(page)) await button(page, "Sessions").click();
  await button(page, "Sessions").blur();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot("sessions-strip.png");
});

test("the panel variant fills a small place of the host", async ({ page }) => {
  await openStory(page, { variant: "panel" }, "parts");
  await expect(page.getByRole("searchbox", { name: "Search sessions" })).toBeVisible();
  await expect(button(page, "Sessions")).toHaveCount(0);
  await expect(button(page, "New chat")).toHaveCount(1);
});
