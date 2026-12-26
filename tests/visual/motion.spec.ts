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
