import { expect, test, type Locator, type Page } from "@playwright/test";
import { button, open, plan, release, send } from "./helpers";

const messages = (page: Page) => page.locator('[data-slot="oc-viewport"]');

/** Places the chat in a longer page, optionally with a height of its own. */
async function embed(page: Page, options: Record<string, string>, height = "auto") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, options);
  await page.addStyleTag({ content: `main { padding-block: 10rem 200rem; } #app { display: grid; height: ${height}; }` });
}

/** How far the page moves when someone turns the wheel over an area. */
async function wheel(page: Page, area: Locator, distance = 200) {
  await area.hover();
  const before = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, distance);
  // Scrolling starts within a few frames. Waiting for a fixed number also shows when nothing moves.
  await page.evaluate(async () => { for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame); });
  return await page.evaluate(() => scrollY) - before;
}

for (const height of ["auto", "44rem"]) {
  test(`the page scrolls over a new chat with ${height} height`, async ({ page }) => {
    await embed(page, {}, height);
    expect(await wheel(page, messages(page))).toBe(200);
  });
}

test("the page scrolls over a chat that grows with its messages", async ({ page }) => {
  await embed(page, {});
  await plan(page);
  expect(await wheel(page, messages(page))).toBe(200);
});

test("the page scrolls over a docked canvas whose content fits", async ({ page }) => {
  await embed(page, { canvas: "docked" });
  await send(page, "Plan");
  for (let step = 0; step < 3; step++) await release(page);
  // A narrow chat shows the canvas in a tab.
  const tab = page.getByRole("tab", { name: "Canvas" });
  await expect(tab.or(button(page, "Show platform")).first()).toBeVisible();
  if (await tab.isVisible()) await tab.click();
  expect(await wheel(page, page.getByRole("region", { name: "Canvas" }).first())).toBe(200);
});

test("messages that scroll keep the page in place at both ends", async ({ page }) => {
  await embed(page, {}, "44rem");
  await send(page, "Compare");
  await expect(page.getByText("Option 60 is direct.")).toBeInViewport();
  expect(await wheel(page, messages(page))).toBe(0);
  await messages(page).evaluate(node => { node.scrollTop = 0; });
  await page.evaluate(() => { scrollTo(0, 100); });
  expect(await wheel(page, messages(page), -200)).toBe(0);
  // Without a height of its own the same chat has nothing left to scroll.
  await page.addStyleTag({ content: "#app { height: auto; }" });
  expect(await wheel(page, messages(page))).toBe(200);
});
