import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";

export const themes = ["light", "dark", "high-contrast"] as const;

export async function open(page: Page, options: Record<string, string> = {}) {
  await page.route("**/models.json", route => route.fulfill({
    json: { data: [{ id: "fast" }, { id: "deep" }], defaultModel: "fast" },
  }));
  await page.goto("/?" + new URLSearchParams(options).toString());
  await expect(page.locator("[data-omnichat-root]").first()).toBeVisible();
}

/**
 * Wait until entrances end and layout is measured. Motion also animates through inline styles,
 * which getAnimations cannot see, so require several identical frames.
 */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    let previous = "";
    for (let frame = 0, same = 0; same < 10; frame++) {
      if (frame > 600) throw new Error("Page did not settle: " + previous.slice(0, 500));
      await new Promise(requestAnimationFrame);
      // Endless indicators and scroll-driven effects never finish.
      const running = document.getAnimations().filter(item => item.playState === "running" &&
        item.timeline === document.timeline && item.effect?.getComputedTiming().iterations !== Infinity).length;
      const next = String(running) + [...document.querySelectorAll("[style]")].map(node => node.getAttribute("style")).join() +
        String(document.querySelectorAll("*").length);
      same = !running && next === previous ? same + 1 : 0;
      previous = next;
    }
  });
}

/** Tags opt in to WCAG 2.2 rules, including target-size, that axe leaves off by default. */
export async function audit(page: Page) {
  await settle(page);
  const { violations, passes, incomplete } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  // An open menu may cover part of a control. Closing it restores the full target, which other steps measure.
  const covered = await page.locator(":popover-open").count() > 0;
  const issues = violations.flatMap(({ id, impact, nodes }) => nodes
    .filter(node => !(covered && id === "target-size" && node.any.some(check =>
      (check.data as { messageKey?: string } | null)?.messageKey === "partiallyObscured")))
    .map(node => ({ id, impact, html: node.html, summary: node.failureSummary })));
  expect(issues).toEqual([]);
  // axe cannot resolve some backgrounds behind a modal backdrop. The wide layouts measure the same content.
  expect([...passes, ...incomplete].map(rule => rule.id)).toEqual(expect.arrayContaining(["color-contrast", "button-name"]));
}

/** The fixture holds each streamed step until released. */
export async function release(page: Page) {
  await page.waitForFunction(() => (window as unknown as { releaseStep(): boolean }).releaseStep());
}

export const composer = (page: Page) => page.getByRole("textbox", { name: "Message", exact: true });
export const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole("button", { name, ...(typeof name === "string" && { exact: true }) });

export async function send(page: Page, prompt: string) {
  await composer(page).fill(prompt);
  await composer(page).press("Enter");
}

export async function plan(page: Page) {
  await send(page, "Plan");
  for (let step = 0; step < 3; step++) await release(page);
  await expect(button(page, "Show platform")).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
}
