import { expect, test, type Page } from "@playwright/test";
import { button, open, plan, release, send } from "./helpers";

const status = (page: Page) => page.locator('[data-slot="oc-chat-status"]');

/** Every animation in flight that moves, scales or pulses faster than 0.5 Hz. */
const spatial = (page: Page) => page.evaluate(() => document.getAnimations().flatMap(item => {
  const effect = item.effect as KeyframeEffect | null;
  const { duration, iterations } = effect?.getComputedTiming() ?? {};
  const moves = effect?.getKeyframes().some(frame => ["transform", "translate", "scale", "rotate", "width", "height", "left", "top"]
    .some(key => key in frame && !["none", "auto"].includes(String(frame[key]))));
  return moves || (iterations === Infinity && Number(duration) < 2000)
    ? [(effect?.target?.getAttribute("data-slot") ?? effect?.target?.tagName ?? "") + (effect?.pseudoElement ?? "")] : [];
}));

test("a polite live region outside the log announces approvals and finished replies once", async ({ page }) => {
  await open(page);
  await expect(status(page)).toHaveAttribute("aria-live", "polite");
  await expect(status(page)).toHaveText("");
  await status(page).evaluate(node => {
    const log: string[] = [];
    Object.assign(window, { announcements: log });
    new MutationObserver(() => { if (node.textContent) log.push(node.textContent); })
      .observe(node, { childList: true, characterData: true, subtree: true });
  });
  await plan(page);
  await expect(status(page)).toHaveText("Reply finished");
  await send(page, "Reserve");
  await expect(status(page)).toHaveText("Approval needed");
  await button(page, "Approve").click();
  await expect(status(page)).toHaveText("Reply finished");
  await send(page, "Fail");
  // The error alert speaks for a failed reply.
  await expect(page.getByRole("alert")).toHaveCount(1);
  await expect(status(page)).toHaveText("");
  expect(await page.evaluate(() => (window as unknown as { announcements: string[] }).announcements))
    .toEqual(["Reply finished", "Approval needed", "Reply finished"]);
});

test("reduced motion removes movement from streaming, panels and layouts", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await send(page, "Plan");
  expect(await spatial(page)).toEqual([]);
  for (let step = 0; step < 3; step++) {
    await release(page);
    expect(await spatial(page)).toEqual([]);
  }
  await button(page, /Thought/).click();
  expect(await spatial(page)).toEqual([]);
  await button(page, "Fast rail").click();
  expect(await spatial(page)).toEqual([]);
  for (const display of ["floating", "drawer", "sheet", "inline-drawer"]) {
    await open(page, { display });
    await button(page, "Open Rail assistant").or(button(page, "Rail assistant")).click();
    expect(await spatial(page)).toEqual([]);
  }
  await open(page, { view: "primitives" });
  for (const name of ["Dialog", "Sheet", "Drawer", "Popover"]) {
    await button(page, name).click();
    expect(await spatial(page)).toEqual([]);
    await page.keyboard.press("Escape");
  }
});

/** Follows one paragraph for as long as the reply takes to end and settle. The final Markdown replaces its element. */
const track = (page: Page, text: string) => page.evaluate(async paragraph => {
  const tops: number[] = [];
  (window as unknown as { releaseStep(): boolean }).releaseStep();
  for (const start = performance.now(); performance.now() - start < 900;) {
    const target = [...document.querySelectorAll("p")].find(node => node.textContent === paragraph);
    if (!target) throw new Error("Missing paragraph");
    tops.push(target.getBoundingClientRect().top);
    await new Promise(requestAnimationFrame);
  }
  return Math.max(...tops) - Math.min(...tops);
}, text);

/** Shows a long reply that waits to finish, in a chat with its own scrolling or in one that grows with the page. */
async function compare(page: Page, options: Record<string, string>) {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, options);
  if (options.display) await button(page, "Open Rail assistant").click();
  await send(page, "Compare");
  // Markdown loads on demand. Until then the reply is one block of plain text.
  await expect(page.locator("p", { hasText: "Option 60 is direct." })).toHaveCount(1);
  await expect(button(page, /^Activity/)).toHaveAttribute("aria-expanded", "true");
  expect(await page.locator('[data-slot="oc-tool-list"]').evaluate(node => node.clientHeight)).toBeGreaterThan(150);
}

for (const motion of ["fluid", "none"]) {
  test(`steps fold after a reply without moving its end, with ${motion} motion`, async ({ page }) => {
    await compare(page, { motion, display: "sheet" });
    await expect(page.getByText("Option 60 is direct.")).toBeInViewport();
    // It still moves a little, because the typing dots make way for the buttons.
    expect(await track(page, "Option 60 is direct.")).toBeLessThan(75);
    await expect(button(page, /^Activity/)).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("Option 60 is direct.")).toBeInViewport();
  });

  for (const layout of [{ display: "sheet" }, {}] as Record<string, string>[]) {
    test(`steps stay for someone who reads further up${layout.display ? "" : " on the page"}, with ${motion} motion`, async ({ page }) => {
      await compare(page, { motion, ...layout });
      if (layout.display) {
        await page.locator('[data-slot="oc-viewport"]').hover();
        await page.mouse.wheel(0, -700);
        await expect(button(page, "Jump to latest")).toBeVisible();
      } else await page.evaluate(() => { scrollTo(0, 1200); });
      const place = () => page.evaluate(() => [...document.querySelectorAll("p")]
        .find(node => node.getBoundingClientRect().top > innerHeight / 3)?.textContent ?? "");
      await expect.poll(place).not.toMatch(/^(Journey|Option [1-5] |$)/);
      expect(await track(page, await place())).toBeLessThan(1);
      await expect(button(page, "Regenerate")).toHaveCount(1);
      await expect(button(page, /^Activity/)).toHaveAttribute("aria-expanded", "true");
    });
  }
}

test("a step in use keeps its place and the keyboard focus when the reply ends", async ({ page }) => {
  await open(page);
  await send(page, "Compare");
  await button(page, /^Weather/).focus();
  await release(page);
  await expect(button(page, "Regenerate")).toHaveCount(1);
  await expect(button(page, /^Weather/)).toBeFocused();
  await expect(button(page, /^Activity/)).toHaveAttribute("aria-expanded", "true");
});

test("the motion check detects movement when motion is allowed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  await send(page, "Plan");
  await expect.poll(() => spatial(page)).not.toEqual([]);
});

test("reduced motion exposes the same content and controls", async ({ page }) => {
  const outcomes: string[] = [];
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await open(page);
    await plan(page);
    await button(page, /^Activity .*2 tool calls/).click();
    await button(page, /Thought/).click();
    const chat = await page.locator('[data-slot="oc-chat-manager"]').ariaSnapshot();
    await open(page, { view: "catalog" });
    await expect(page.getByText("Enter a passenger name")).toBeVisible();
    const catalog = await page.locator("[data-omnichat-root]").ariaSnapshot();
    outcomes.push((chat + catalog).replace(/\d+(\.\d+)? m?s\b/g, "time"));
  }
  expect(outcomes[0]).toContain("Show platform");
  expect(outcomes[1]).toBe(outcomes[0]);
});
