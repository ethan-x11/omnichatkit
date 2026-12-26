import { expect, test, type Page } from "@playwright/test";
import { converse, openPanel, openStory } from "./chat";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const slot = (name: string) => `[data-slot="${name}"]`;
const box = async (page: Page, selector: string) => {
  const { x = 0, y = 0, width = 0, height = 0 } = await page.locator(selector).boundingBox() ?? {};
  return { x, y, width, height };
};
const size = async (page: Page, selector: string) => {
  const { width, height } = await box(page, selector);
  return [Math.round(width), Math.round(height)];
};
const look = async (page: Page, selector: string) => page.locator(selector).evaluate(node => {
  const { borderTopWidth, borderTopLeftRadius, marginTop } = getComputedStyle(node);
  return [borderTopWidth, borderTopLeftRadius, marginTop];
});
const view = (page: Page) => page.viewportSize() ?? { width: 0, height: 0 };
/** Everything a host might set on the panel that would keep it from filling the window. */
const stubborn = ".host-panel { margin: 2rem; inset: 3rem; min-width: 10rem; max-width: 20rem; max-height: 20rem }";

test("a chat takes its size, border and colors from the page, and gets them back after full screen", async ({ page }) => {
  await openStory(page, {}, "styled");
  const { width, height } = view(page);
  // As a flex item it leaves room for the content beside it.
  const [chat = 0, tall] = await size(page, ".host-chat");
  const beside = await box(page, "aside");
  expect(tall).toBe(480);
  expect(Math.round(beside.x - 16)).toBe(chat + 16);
  expect(await look(page, ".host-chat")).toEqual(["2px", "24px", "0px"]);
  const inner = await size(page, slot("oc-omni-chat"));
  expect(inner).toEqual([chat - 4, 476]);
  expect(await page.locator(".host-chat").evaluate(node => getComputedStyle(node).backgroundColor)).toBe("rgb(255, 250, 243)");

  await button(page, "Full screen").click();
  await expect.poll(() => size(page, slot("oc-omni-chat"))).toEqual([width, height]);
  expect(await page.locator(slot("oc-omni-chat")).evaluate(node => getComputedStyle(node).backgroundColor)).toBe("rgb(255, 250, 243)");
  await button(page, "Exit full screen").click();
  await expect.poll(() => size(page, slot("oc-omni-chat"))).toEqual(inner);
  expect(await size(page, ".host-chat")).toEqual([chat, tall]);
});

test("a floating window has the page's size and border, and its round button does not", async ({ page }) => {
  await openStory(page, { display: "floating" }, "styled");
  const { width, height } = view(page);
  const frame = slot("oc-layout-frame");
  expect(await size(page, frame)).toEqual([56, 56]);
  await openPanel(page);
  if (width < 768) {
    await page.addStyleTag({ content: stubborn });
    await expect.poll(() => size(page, ".host-panel")).toEqual([width, height]);
    expect(await look(page, ".host-panel")).toEqual(["3px", "0px", "0px"]);
  } else {
    // 60rem is taller than the window, so the chat keeps its distance from both edges.
    await expect.poll(() => size(page, ".host-panel")).toEqual([480, height - 40]);
    expect(await look(page, ".host-panel")).toEqual(["3px", "32px", "0px"]);
    expect((await look(page, slot("oc-layout-body")))[1]).toBe("32px");
    await page.addStyleTag({ content: stubborn });
    await button(page, "Full screen").click();
    await expect.poll(() => box(page, ".host-panel")).toEqual({ x: 0, y: 0, width, height });
    expect(await look(page, ".host-panel")).toEqual(["3px", "0px", "0px"]);
    await button(page, "Exit full screen").click();
  }
  await button(page, "Close Rail assistant").click();
  await expect.poll(() => size(page, frame)).toEqual([56, 56]);
});

for (const display of ["sheet", "drawer"] as const) test(`a ${display} has the page's size, but is never larger than the window`, async ({ page }) => {
  await openStory(page, { display }, "styled");
  const { width, height } = view(page);
  await openPanel(page);
  await expect.poll(() => size(page, ".host-panel")).toEqual([Math.min(480, width), height]);
  // Square contents would cover the corners of the border.
  expect((await look(page, slot("oc-layout-body")))[1]).toBe("32px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.addStyleTag({ content: stubborn });
  // Up to 420 px these panels fill the window already and have no icon for it.
  if (display === "sheet" && width <= 420) return;
  await button(page, "Full screen").click();
  await expect.poll(() => box(page, ".host-panel")).toEqual({ x: 0, y: 0, width, height });
});

for (const [display, dockPosition] of [["inline-sheet", "right"], ["inline-drawer", "left"], ["inline-drawer", "bottom"]] as const) {
  test(`an ${display} at the ${dockPosition} takes the page's size from the content beside it`, async ({ page }) => {
    test.skip(view(page).width < 1024, "A small window shows it as a modal panel.");
    await openStory(page, { display, dockPosition }, "styled");
    await openPanel(page);
    const place = await box(page, slot("oc-layout") + "[data-push]");
    // 60rem is taller than the chat's place, where it would hide the message field.
    await expect.poll(() => size(page, ".host-panel")).toEqual([480, Math.round(place.height)]);
    await expect(page.getByRole("textbox", { name: "Message", exact: true })).toBeInViewport({ ratio: 1 });
    expect((await look(page, slot("oc-layout-body")))[1]).toBe("32px");
    if (dockPosition !== "bottom") expect((await box(page, slot("oc-layout-host"))).width).toBeCloseTo(place.width - 480, 0);
  });
}

test("separate parts arrange themselves, and the list has its own width only while it is open", async ({ page }) => {
  await openStory(page, {}, "styled-parts");
  const { width, height } = view(page);
  const list = ".host-list";
  const chat = slot("oc-chat-manager");
  const stacked = width < 768;
  if (!stacked) {
    expect(await size(page, list)).toEqual([352, height - 32]);
    // The border and padding of the column are around it. Before, it stayed at 18rem.
    expect((await size(page, slot("oc-session-panel")))[0]).toBe(352 - 4 - 32);
    expect((await box(page, chat)).x).toBe(16 + 352 + 16);
    await button(page, "Sessions").click();
  }
  // Closed, only its icon is left: 2.5rem with the padding and border.
  expect(await size(page, list)).toEqual(stacked ? [width - 32, 60] : [60, height - 32]);
  await converse(page);
  const canvas = await box(page, ".host-card:last-child");
  const main = await box(page, chat);
  // flex: 2 beside flex: 1. The chat's own padding comes on top.
  if (stacked) {
    expect(canvas.y).toBeCloseTo(main.y + main.height + 16, 0);
    expect(main.height / canvas.height).toBeGreaterThan(1.95);
  } else {
    expect(canvas.x).toBeCloseTo(main.x + main.width + 16, 0);
    expect(main.width / canvas.width).toBeGreaterThan(1.95);
  }
  expect(await page.locator(".host-ticket").evaluate(node => getComputedStyle(node).paddingTop)).toBe("32px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect(page).toHaveScreenshot("styled-parts.png");
});

test("a closed list without a button of its own leaves no column", async ({ page }) => {
  await openStory(page, { controls: "!true", variant: "drawer" }, "styled-parts");
  await page.addStyleTag({ content: ".host-list { flex: 1; min-width: 5rem; margin: 1rem; box-shadow: 0 0 9px red }" });
  expect(await size(page, ".host-list")).toEqual([0, 0]);
  expect(await page.locator(".host-list").evaluate(node => {
    const { margin, boxShadow, borderTopWidth } = getComputedStyle(node);
    return [margin, boxShadow, borderTopWidth];
  })).toEqual(["0px", "none", "0px"]);
});
