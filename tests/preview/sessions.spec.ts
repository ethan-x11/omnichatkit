import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
async function open(page: Page) {
  await page.goto("/v2-preview/sessions");
  await expect(button(page, "Sessions")).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(button(page, "Osaka food tour")).toBeVisible();
}

test("switch layouts, navigate sessions by keyboard, rename and restore a transcript", async ({ page }) => {
  await open(page);
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  const manager = page.locator('[data-slot="oc-session-manager"]');
  await expect(manager).toHaveAttribute("data-variant", mobile ? "drawer" : "inline-drawer");
  const osaka = button(page, "Osaka food tour");
  await osaka.press("End");
  await expect(button(page, "Tokyo by night")).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await expect(osaka).toBeFocused();
  await osaka.press("F2");
  const editor = page.getByLabel("Session title");
  await editor.press("Escape");
  await expect(osaka).toBeFocused();
  await osaka.press("F2");
  await editor.fill("Dinner plans");
  await editor.press("Enter");
  const saved = button(page, "Dinner plans");
  await expect(saved).toBeFocused();
  await saved.press("Enter");
  await expect(page.getByText("Dotonbori", { exact: true })).toBeVisible();
  if (mobile) await expect(page.getByRole("dialog")).toHaveCount(0);
  const layouts = page.getByRole("group", { name: "Layout" });
  for (const kind of ["inline-sheet", "sheet", "drawer"]) {
    await layouts.getByRole("button", { name: kind.replace("-", " "), exact: true }).click();
    await expect(manager).toHaveAttribute("data-variant", mobile ? "drawer" : kind);
    if (!(await page.getByRole("searchbox").isVisible())) await button(page, "Sessions").click();
    if (!mobile && kind === "inline-sheet") continue;
    await expect(page.getByRole("dialog", { name: "Sessions" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(button(page, "Sessions")).toBeFocused();
  }
});

test("search, pin, tag, archive and undo a confirmed deletion", async ({ page }) => {
  await open(page);
  const click = (name: string) => button(page, name).click();
  const search = page.getByRole("searchbox");
  await search.fill("No matches");
  await click("Clear search");
  const actions = "Actions for Osaka food tour";
  await click(actions);
  await click("Pin");
  await click("Undo");
  await click(actions);
  await click("Tags");
  await page.getByLabel("Tags", { exact: true }).fill("Train, Food, Train");
  await click("Save");
  await expect(page.getByText("Train", { exact: true })).toHaveCount(1);
  await click(actions);
  await click("Archive");
  await expect(button(page, "Osaka food tour")).toHaveCount(0);
  await click("Undo");
  await button(page, "Osaka food tour").press("Delete");
  const dialog = page.getByRole("dialog", { name: "Delete this session?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Delete session" }).click();
  await expect(button(page, "Osaka food tour")).toHaveCount(0);
  await expect(button(page, "Undo")).toBeInViewport();
  await click("Undo");
  await expect(button(page, "Osaka food tour")).toBeVisible();
  await click("Archived");
  await expect(button(page, "Lake Biwa")).toBeVisible();
});

test("resolve a stale revision without overwriting the remote session", async ({ page }) => {
  await page.goto("/v2-preview/sessions");
  await button(page, "Simulate conflict").click();
  await page.keyboard.press("Control+k");
  await button(page, "Actions for Kyoto day trip").click();
  await button(page, "Rename").click();
  const input = page.getByLabel("Session title");
  await input.fill("My copy");
  await input.press("Enter");
  await expect(button(page, "Reload")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button(page, "Fork").click();
  await expect(button(page, "Actions for My copy")).toBeVisible();
  await expect(button(page, "Actions for Kyoto day trip (updated)")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
