import { expect, test, type Page } from "@playwright/test";
import { converse, displays, openPanel, openStory } from "./chat";

test.use({ reducedMotion: "no-preference" });

const panels = displays.filter(display => display !== "embedded");
const still = { animations: "allow" } as const;

/** How many distinct positions the panel was drawn at while it opened. */
async function countPositions(page: Page) {
  await page.evaluate(() => {
    const seen = new Set<string>();
    Object.assign(window, { frames: seen });
    const record = () => {
      const box = document.querySelector("[data-slot=oc-layout-body]")?.getBoundingClientRect();
      if (box?.width) seen.add([box.x, box.y, box.width, box.height].map(Math.round).join());
      requestAnimationFrame(record);
    };
    record();
  });
  await openPanel(page);
  await page.waitForTimeout(100);
  return page.evaluate(() => (window as unknown as { frames: Set<string> }).frames.size);
}

for (const display of displays) test(`${display} animates to its reduced-motion baseline`, async ({ page }) => {
  await openStory(page, { display, motionPreset: "fluid" });
  if (display !== "embedded") await openPanel(page);
  await converse(page);
  await expect(page).toHaveScreenshot(`${display}-light.png`, still);
});

for (const display of panels) test(`${display} closes to the frame it opened from`, async ({ page }) => {
  await openStory(page, { display, motionPreset: "fluid" });
  await expect(page).toHaveScreenshot(`${display}-closed.png`, still);
  await openPanel(page);
  await page.getByRole("button", { name: "Close Rail assistant" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot(`${display}-closed.png`, still);
});

for (const motionPreset of ["fluid", "snappy", "minimal", "none"]) {
  test(`${motionPreset} disclosures end on the same frame`, async ({ page }) => {
    await openStory(page, { motionPreset });
    await converse(page);
    const thought = page.getByRole("button", { name: /^Thought/ });
    await thought.click();
    await page.getByRole("button", { name: /^Search trains/ }).click();
    await expect(page.getByText("Comparing the morning trains.")).toBeVisible();
    await expect(page.getByRole("cell", { name: "24", exact: true })).toBeVisible();
    await thought.scrollIntoViewIfNeeded();
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot("disclosures-open.png", still);
  });
}

test("the drawer moves with motion allowed and appears in place without it", async ({ page }) => {
  await openStory(page, { display: "drawer" });
  expect(await countPositions(page)).toBeGreaterThan(2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openStory(page, { display: "drawer" });
  expect(await countPositions(page)).toBe(1);
});

for (const [display, dockPosition] of [
  ["sheet", "right"], ["sheet", "left"], ["drawer", "bottom"], ["drawer", "top"],
  ["inline-sheet", "right"], ["inline-drawer", "bottom"], ["inline-drawer", "top"],
] as const) test(`${display} slides in from the ${dockPosition} and leaves the page where it is`, async ({ page }) => {
  await openStory(page, { display, dockPosition }, "styled");
  // The browser scrolls to the control it focuses. Give it room to move the page.
  await page.addStyleTag({ content: "body::before, body::after { content: ''; display: block; height: 900px }" });
  const before = await page.evaluate(() => {
    scrollTo(0, 850);
    // How far the panel is from its place, as a share of its size. It counts as far away until it is drawn.
    const slide = { furthest: 0, now: 1 };
    Object.assign(window, { slide });
    const record = () => {
      const body = document.querySelector("[data-slot=oc-layout-body]");
      const place = body?.parentElement;
      const [box, frame] = [body?.getBoundingClientRect(), place?.getBoundingClientRect()];
      if (place && box?.width && frame) {
        slide.now = Math.max(Math.abs(box.x - frame.x - place.clientLeft) / box.width, Math.abs(box.y - frame.y - place.clientTop) / box.height);
        slide.furthest = Math.max(slide.furthest, slide.now);
      }
      requestAnimationFrame(record);
    };
    record();
    return scrollY;
  });
  await openPanel(page);
  const slide = () => page.evaluate(() => (window as unknown as { slide: { furthest: number; now: number } }).slide);
  await expect.poll(async () => (await slide()).now).toBe(0);
  // Half the way is what is left when the browser scrolls the panel to the focused control.
  expect((await slide()).furthest).toBeGreaterThan(.6);
  expect(await page.evaluate(() => scrollY)).toBe(before);
});
