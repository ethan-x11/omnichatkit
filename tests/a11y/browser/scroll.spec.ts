import { expect, test, type Locator, type Page } from "@playwright/test";
import { button, composer, open, plan, release, send } from "./helpers";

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

/** Whether the middle of an element can be seen and clicked. */
const reachable = (element: Locator) => element.evaluate(node => {
  const { left, top, width, height } = node.getBoundingClientRect();
  return node.contains(document.elementFromPoint(left + width / 2, top + height / 2));
});

for (const height of ["25rem", "30rem"]) for (const prompt of ["Reserve", "Reserve for a group"]) {
  test(`"${prompt}" keeps its buttons and the message field in a chat of ${height}`, async ({ page }) => {
    await embed(page, {}, height);
    await page.addStyleTag({ content: "#app { overflow: hidden; }" });
    await send(page, prompt);
    const review = page.getByRole("group", { name: "Approve “Reserve seats”?" });
    await expect(review.getByText("reserveSeats")).toBeVisible();
    await page.locator("#app").evaluate(node => { node.scrollIntoView({ block: "center" }); });
    // The smallest chat on a phone has no room for the message field until the request is answered.
    const field = height === "25rem" && (page.viewportSize()?.width ?? 0) < 480 ? [] : [composer(page)];
    const seen = async () => (await Promise.all([button(review, "Approve"), button(review, "Edit arguments"),
      button(review, "Reject"), ...field].map(reachable))).every(Boolean);
    expect(await seen()).toBe(true);
    for (const text of ["Approve “Reserve seats”?", "seats", "2"]) expect(await reachable(review.getByText(text, { exact: true }))).toBe(true);
    // Everything else scrolls inside the request and stops above the buttons.
    for (const item of [review.getByRole("definition").last(), review.getByLabel("Rejection reason")]) {
      await item.scrollIntoViewIfNeeded();
      if (await item.getAttribute("aria-label")) await item.focus();
      expect(await reachable(item)).toBe(true);
    }
    expect(await seen()).toBe(true);
    await button(review, "Edit arguments").click();
    await review.getByLabel("Tool arguments").fill("{");
    await button(review, "Approve edits").click();
    expect(await reachable(review.getByRole("alert"))).toBe(true);
    await button(review, "Reject").click();
    await expect(review).toHaveCount(0);
    expect(await reachable(composer(page))).toBe(true);
  });
}

test("a small request needs no scrolling in a chat of a common size", async ({ page }) => {
  // The message field of this chat takes two rows on a phone.
  await embed(page, {}, (page.viewportSize()?.width ?? 0) < 480 ? "34rem" : "30rem");
  await page.addStyleTag({ content: "#app { overflow: hidden; }" });
  await send(page, "Reserve");
  const review = page.getByRole("group", { name: "Approve “Reserve seats”?" });
  await expect(review).toBeVisible();
  await page.locator("#app").evaluate(node => { node.scrollIntoView({ block: "center" }); });
  expect(await reachable(review.getByLabel("Rejection reason"))).toBe(true);
  expect(await reachable(composer(page))).toBe(true);
  expect(await review.evaluate(node => node.scrollHeight - node.clientHeight)).toBe(0);
});

test("two requests in a short chat are answered one after the other, each with its arguments in view", async ({ page }) => {
  await embed(page, {}, "30rem");
  await page.addStyleTag({ content: "#app { overflow: hidden; }" });
  await send(page, "Reserve twice");
  const reviews = page.getByRole("group", { name: "Approve “Reserve seats”?" });
  await expect(reviews).toHaveCount(2);
  await page.locator("#app").evaluate(node => { node.scrollIntoView({ block: "center" }); });
  for (const seats of ["1", "3"]) {
    const review = reviews.first();
    expect(await reachable(review.getByText(seats, { exact: true }))).toBe(true);
    expect(await reachable(button(review, "Reject"))).toBe(true);
    await button(review, "Reject").click();
    await expect(review.getByText(seats, { exact: true })).toHaveCount(0);
  }
  expect(await reachable(composer(page))).toBe(true);
});

test("a request in a chat with room shows everything without scrolling", async ({ page }) => {
  await embed(page, {});
  await send(page, "Reserve for a group");
  const review = page.getByRole("group", { name: "Approve “Reserve seats”?" });
  await expect(review).toBeVisible();
  expect(await review.evaluate(node => node.scrollHeight - node.clientHeight)).toBe(0);
});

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
