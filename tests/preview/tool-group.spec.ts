import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";

function top(element: Locator) {
  return element.evaluate(node => node.getBoundingClientRect().top + window.scrollY);
}

test("parallel tool updates keep the open call, sibling and following content in place", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => { errors.push(error.message); });
  await page.goto("/v1-preview/tools");
  await page.getByRole("button", { name: "Parallel tools" }).click();
  const summary = page.getByRole("button", { name: /3 tools/ });
  await expect(summary).toHaveAccessibleName("Running 3 tools (2 complete, 1 pending)");
  await expect(summary).toHaveAttribute("aria-expanded", "false");
  const fares = page.getByRole("button", { name: /Fares/ });
  await expect(fares).toHaveCount(0);
  await summary.press("Enter");
  await fares.press("Space");
  await expect(fares).toHaveAttribute("aria-expanded", "true");
  const seats = page.getByRole("button", { name: /Seats/ });
  const finish = page.getByRole("button", { name: "Finish fare search" });
  await finish.scrollIntoViewIfNeeded();
  await summary.evaluate(node => Promise.all(node.parentElement?.getAnimations({ subtree: true })
    .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished) ?? []));
  const before = [await top(seats), await top(finish)];
  await finish.click();
  await expect(summary).toHaveAccessibleName("Finished 3 tools (3 complete)");
  await expect(fares).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("table")).toContainText("Standard");
  const replay = page.getByRole("button", { name: "Replay fare search" });
  expect([await top(seats), await top(replay)]).toEqual(before);
  await expect(replay).toBeFocused();
  expect(await top(page.getByRole("cell", { name: "Standard" }))).toBeLessThan(await top(seats) - 24);
  await seats.click();
  await expect(page.getByText("Seat assignment")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const panel = page.getByRole("group", { name: /3 tools/ });
  await expect(panel).toHaveCSS("transition-property", "opacity");
  await summary.press("Space");
  await expect(fares).toHaveCount(0);
  await summary.press("Enter");
  await expect(fares).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
