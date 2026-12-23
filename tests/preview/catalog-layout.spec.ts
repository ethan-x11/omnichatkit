import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("catalog tabs retain edits and the native modal contains keyboard focus", async ({ page }) => {
  await page.goto("/v2-a2ui-lab/layout");
  const summary = page.getByRole("tab", { name: "Overview" });
  await summary.press("ArrowRight");
  const seats = page.getByRole("tab", { name: "Seat plan" });
  await expect(seats).toHaveAttribute("aria-selected", "true");
  const note = page.getByLabel("Seat preference");
  await note.fill("Window");
  await page.getByRole("button", { name: "Add a stop" }).click();
  await expect(seats).toHaveAttribute("aria-selected", "true");
  await summary.click();
  await seats.click();
  await expect(note).toHaveValue("Window");
  await summary.click();
  const trigger = page.getByRole("button", { name: "Ticket details" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Ticket details" });
  const close = dialog.getByRole("button", { name: "Close" });
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("link")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator('[data-slot="oc-card"]')).toHaveCount(2);
  const divider = page.locator('[role="separator"][aria-orientation="vertical"]');
  expect(await divider.evaluate(el => el.clientHeight === el.parentElement?.clientHeight)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("a live list switches at 101 items and scrolls to the final template in both directions", async ({ page }) => {
  await page.goto("/v2-a2ui-lab/layout");
  const viewport = page.getByRole("region", { name: "Train stops" });
  const items = viewport.getByRole("listitem");
  await expect(items).toHaveCount(100);
  await page.getByRole("button", { name: "Add a stop" }).click();
  await expect(items.first()).toHaveAttribute("aria-setsize", "101");
  for (const axis of ["vertical", "horizontal"]) {
    await page.getByLabel("Direction").selectOption(axis);
    await expect(viewport).toHaveAttribute("data-orientation", axis);
    await viewport.scrollIntoViewIfNeeded();
    expect(await items.count()).toBeLessThan(40);
    await expect(async () => {
      await viewport.evaluate(el => { el.scrollTo(el.scrollWidth, el.scrollHeight); });
      await expect(viewport.getByText("Stop 101")).toBeInViewport({ timeout: 750 });
    }).toPass({ timeout: 5000 });
  }
  await page.getByRole("button", { name: "Remove a stop" }).click();
  await expect(items).toHaveCount(100);
  await expect(viewport.getByText("Stop 101")).toHaveCount(0);
});
