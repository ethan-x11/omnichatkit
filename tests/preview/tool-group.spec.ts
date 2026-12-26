import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";

function top(element: Locator) {
  return element.evaluate(node => node.getBoundingClientRect().top + window.scrollY);
}

test("tool updates keep the open call, its focus and the calls above it in place", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => { errors.push(error.message); });
  await page.goto("/v1-preview/tools");
  await page.getByRole("button", { name: "Parallel tools" }).click();
  const summary = page.getByRole("button", { name: /3 tool calls/ });
  await expect(summary).toHaveAccessibleName(/^Activity · \d+ ms 3 tool calls · 1 running$/);
  await expect(summary).toHaveAttribute("aria-expanded", "true");
  const fares = page.getByRole("button", { name: /Fares/ });
  await fares.press("Space");
  await expect(fares).toHaveAttribute("aria-expanded", "true");
  const trains = page.getByRole("button", { name: /Trains/ });
  const seats = page.getByRole("button", { name: /Seats/ });
  const finish = page.getByRole("button", { name: "Finish fare search" });
  await finish.scrollIntoViewIfNeeded();
  await summary.evaluate(node => Promise.all(node.parentElement?.getAnimations({ subtree: true })
    .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished) ?? []));
  const before = [await top(trains), await top(fares)];
  await finish.click();
  await expect(summary).toHaveAccessibleName(/^Activity · \d+ ms 3 tool calls$/);
  await expect(fares).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("table")).toContainText("Standard");
  const replay = page.getByRole("button", { name: "Replay fare search" });
  expect([await top(trains), await top(fares)]).toEqual(before);
  await expect(replay).toBeFocused();
  expect(await top(page.getByRole("cell", { name: "Standard" }))).toBeLessThan(await top(seats) - 24);
  // A result with an interface is in view from the start.
  await expect(seats).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Seat assignment")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const panel = page.getByRole("group", { name: /3 tool calls/ });
  await expect(panel).toHaveCSS("transition-property", "opacity");
  await summary.press("Space");
  await expect(fares).toHaveCount(0);
  await summary.press("Enter");
  await expect(fares).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
