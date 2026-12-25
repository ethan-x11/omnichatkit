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

for (const [display, theme] of [...themes.map(theme => ["floating", theme] as const), ["embedded", "light"] as const]) {
  test(`branded ${display} matches its ${theme} baselines`, async ({ page }) => {
    await openStory(page, { display, theme }, "branded");
    if (display !== "embedded") {
      if (theme === "light") await expect(page).toHaveScreenshot(`branded-${display}-closed.png`);
      await openPanel(page);
      await page.getByRole("button", { name: "Close Rail assistant" }).blur();
    }
    await expect(page.getByText("How can I help you?")).toBeVisible();
    await expect(page).toHaveScreenshot(`branded-${display}-${theme}-welcome.png`);
    await page.getByRole("button", { name: "Trains to Bay Point" }).click();
    await expect(page.getByRole("button", { name: "Save trip" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Departs" })).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot(`branded-${display}-${theme}.png`);
  });
}

test("a long title and an oversized logo fit the header", async ({ page }) => {
  for (const display of ["embedded", "floating"]) {
    await openStory(page, { display }, "long-brand");
    if (display === "floating") await page.getByRole("button", { name: /^Open Rail/ }).click();
    const wide = display === "embedded" && (page.viewportSize()?.width ?? 0) >= 768;
    const heading = page.locator('[data-slot="oc-layout-heading"]');
    const sidebar = page.locator('[data-slot="oc-sidebar-heading"]');
    const brand = wide ? sidebar : heading;
    await expect(heading).toBeVisible();
    // The logo is drawn at 640 by 640. Wait for the panel to finish opening.
    await expect.poll(() => brand.locator("svg").first().boundingBox()).toMatchObject({ width: 32, height: 32 });
    expect(await page.locator('[data-slot="oc-empty-chat"] svg').boundingBox()).toMatchObject({ width: 48, height: 48 });
    const fits = async () => {
      for (const part of wide ? [heading, sidebar] : [heading]) {
        expect(await part.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
      }
    };
    await fits();
    await expect(heading.getByRole("button", { name: "Help" })).toBeInViewport({ ratio: 1 });
    for (const name of ["New chat", "Sessions", "Full screen"]) {
      const icon = page.getByRole("button", { name, exact: true });
      if (name !== "Full screen" || display === "embedded" || (page.viewportSize()?.width ?? 0) >= 768) await expect(icon).toBeInViewport({ ratio: 1 });
    }
    if (display === "floating") await expect(heading.getByRole("button", { name: /^Close/ })).toBeInViewport({ ratio: 1 });
    if (wide) {
      await page.getByRole("button", { name: "Sessions", exact: true }).click();
      await expect(heading.getByText("Rail assistant for coastal and mountain journeys")).toBeVisible();
      expect(await sidebar.locator("svg").first().boundingBox()).toMatchObject({ width: 32, height: 32 });
      await fits();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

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
