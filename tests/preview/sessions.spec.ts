import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}
async function open(page: Page) {
  await page.goto("/v1-preview/sessions");
  await expect(button(page, "Sessions")).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect(button(page, "Osaka food tour")).toBeVisible();
}

test("the customized session search keeps its shortcut and clear action", async ({ page }) => {
  await open(page);
  const search = page.getByRole("searchbox");
  await search.fill("Paris");
  await expect(page.getByText("No saved trips match “Paris”.")).toBeVisible();
  await button(page, "Clear search").press("Enter");
  await expect(search).toHaveValue("");
  await expect(button(page, "Kyoto day trip")).toBeVisible();
});

test("switch layouts, navigate sessions by keyboard, rename and restore a transcript", async ({ page }) => {
  await open(page);
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  const manager = page.locator('[data-slot="oc-session-manager"]');
  await expect(manager).toHaveAttribute("data-variant", mobile ? "dropdown" : "inline-drawer");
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
    await expect(manager).toHaveAttribute("data-variant", !mobile ? kind : kind === "inline-sheet" ? "dropdown" : "drawer");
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
  await button(page, "Osaka food tour").hover();
  await click("Pin Osaka food tour");
  await expect(button(page, "Unpin Osaka food tour")).toBeVisible();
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

test("inline actions reveal on hover and focus, and the popup leaves the list in place", async ({ page }) => {
  await open(page);
  const title = button(page, "Osaka food tour");
  const pin = button(page, "Pin Osaka food tour");
  const more = button(page, "Actions for Osaka food tour");
  const menu = page.getByRole("dialog", { name: "Actions for Osaka food tour" });
  await page.mouse.move(0, 0);
  await expect(more).toHaveCSS("opacity", "0");
  await title.hover();
  await expect(more).toHaveCSS("opacity", "1");
  await expect(pin).toHaveCSS("opacity", "1");
  const top = () => page.getByRole("button", { name: /^Hakone hot springs/ }).evaluate(node => node.getBoundingClientRect().top);
  const before = await top();
  await more.click();
  await expect(menu).toBeInViewport({ ratio: 1 });
  const trigger = await more.boundingBox();
  const popup = await menu.boundingBox();
  if (!trigger || !popup) throw new Error("Missing session menu bounds");
  expect(Math.abs(trigger.x + trigger.width - popup.x - popup.width)).toBeLessThan(2);
  const gap = popup.y > trigger.y ? popup.y - trigger.y - trigger.height : trigger.y - popup.y - popup.height;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(12);
  await expect(menu.getByRole("button")).toHaveText(["Rename", "Tags", "Archive", "Delete"]);
  expect(await top()).toBe(before);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
  await page.mouse.move(0, 0);
  await title.focus();
  await page.keyboard.press("Tab");
  await expect(pin).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu.getByRole("button", { name: "Rename" })).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // On short screens the menu opens upward over the center of the search field.
  await page.getByRole("searchbox").click({ position: { x: 40, y: 20 } });
  await expect(menu).toBeHidden();
  await more.click();
  await menu.getByRole("button", { name: "Delete" }).click();
  await expect(menu).toBeHidden();
  await button(page, "Cancel").click();
  await expect(title).toBeFocused();
});

test("long session titles leave both controls accessible and preserve the complete name", async ({ page }) => {
  await open(page);
  const title = "Hakone hot springs and a weekend in the mountains near Lake Ashi";
  const name = button(page, title);
  await name.hover();
  const text = name.locator("span");
  await expect(text).toHaveCSS("text-overflow", "ellipsis");
  await expect(text).toHaveAttribute("title", title);
  expect(await text.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  const pin = button(page, "Pin " + title);
  const trigger = button(page, "Actions for " + title);
  await expect(pin).toBeInViewport({ ratio: 1 });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.click();
  const menu = page.getByRole("dialog", { name: "Actions for " + title });
  await expect(menu).toBeInViewport({ ratio: 1 });
  await expect(menu.getByText(title, { exact: true })).toBeVisible();
  await menu.getByRole("button", { name: "Rename" }).click();
  const input = page.getByLabel("Session title");
  await expect(input).toHaveValue(title);
  const unbroken = "Long".repeat(80);
  await input.fill(unbroken);
  await input.press("Enter");
  const more = button(page, "Actions for " + unbroken);
  const viewport = page.viewportSize();
  if (viewport && viewport.width >= 768) {
    // The full menu cannot fit on either side of a centered trigger in a short window.
    await page.setViewportSize({ width: viewport.width, height: 360 });
    await more.evaluate(node => { node.scrollIntoView({ block: "center" }); });
  }
  await more.click();
  const popup = page.getByRole("dialog", { name: "Actions for " + unbroken });
  await expect(popup).toBeInViewport({ ratio: 1 });
  expect(await popup.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await popup.getByRole("button", { name: "Rename" }).click();
  await expect(input).toHaveValue(unbroken);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test("resolve a stale revision without overwriting the remote session", async ({ page }) => {
  await page.goto("/v1-preview/sessions");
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
