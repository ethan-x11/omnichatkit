import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const route = "/v1-ui-lab/overlays";
const themes = ["Light", "Dark", "High contrast"];

test("modal overlays contain keyboard focus, retain their theme and restore focus on Escape", async ({ page }) => {
  await page.goto(route);
  for (const theme of themes) {
    const region = page.getByRole("region", { name: theme, exact: true });
    for (const [kind, title] of [["Dialog", "Your ticket"], ["Sheet", "Journey details"], ["Drawer", "Choose a seat"]] as const) {
      const trigger = region.getByRole("button", { name: new RegExp("^" + kind) });
      await trigger.click();
      const panel = page.getByRole("dialog", { name: title });
      await expect(panel).toHaveAttribute("aria-modal", "true");
      expect(await panel.evaluate(node => node.matches(":modal"))).toBe(true);
      await expect(panel).toHaveCSS("color", await region.evaluate(node => getComputedStyle(node).color));
      const close = panel.getByRole("button", { name: "Close" });
      await expect(close).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(panel.getByRole("button").last()).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      await trigger.evaluate(node => { node.focus(); });
      await expect(close).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
  }
});

test("drawer selections stay local, the handle dismisses, and backdrop clicks close the sheet", async ({ page }) => {
  await page.goto("/v1-ui-lab");
  await page.getByRole("link", { name: "Overlays" }).click();
  await expect(page).toHaveURL(route);
  const region = page.getByRole("region", { name: "Dark", exact: true });
  const drawer = region.getByRole("button", { name: /Drawer/ });
  await drawer.click();
  await page.getByRole("button", { name: "13C" }).click();
  await expect(drawer).toBeFocused();
  await expect(region.getByText("Seat 13C")).toBeVisible();
  await expect(page.getByText("Seat 12A")).toHaveCount(2);
  await drawer.click();
  const handle = await page.locator('[data-slot="oc-drawer-handle"]').boundingBox();
  if (!handle) throw new Error("Missing handle");
  await page.mouse.move(handle.x + 16, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x + 16, handle.y + 80);
  await page.mouse.up();
  await expect(drawer).toBeFocused();
  const sheet = region.getByRole("button", { name: /Sheet/ });
  await sheet.click();
  await page.mouse.click(3, 120);
  await expect(sheet).toBeFocused();
});

test("popover and tooltip dismiss without trapping keyboard or stealing outside focus", async ({ page }) => {
  await page.goto(route);
  const region = page.getByRole("region", { name: "Light", exact: true });
  const trigger = region.getByRole("button", { name: /Popover/ });
  const help = region.getByRole("button", { name: /Tooltip/ });
  const popup = page.getByRole("dialog", { name: "Platform 6" });
  await trigger.click();
  await expect(popup).toBeVisible();
  await expect(popup).not.toHaveAttribute("aria-modal", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  // Tab scrolls the page. A pointer left here would then hover the tooltip and reopen it after Escape.
  await page.mouse.move(0, 0);
  await page.keyboard.press("Tab");
  await expect(popup).toHaveCount(0);
  await expect(help).toBeFocused();
  await expect(help).toHaveAccessibleDescription(/overhead rack/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await expect(help).toBeFocused();
  await trigger.click();
  const outside = page.getByRole("button", { name: "Violet", exact: true });
  await outside.click();
  await expect(popup).toHaveCount(0);
  await expect(outside).toBeFocused();
  await help.hover();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("overlays fit the viewport and pass accessibility checks", async ({ page }) => {
  await page.goto(route);
  for (const [theme, kind] of [["Light", "Dialog"], ["Dark", "Sheet"], ["High contrast", "Drawer"]] as const) {
    const region = page.getByRole("region", { name: theme, exact: true });
    await region.getByRole("button", { name: new RegExp("^" + kind) }).click();
    const box = await page.getByRole("dialog").boundingBox();
    const viewport = page.viewportSize();
    if (!box || !viewport) throw new Error("No panel bounds");
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map(item => item.id)).toEqual([]);
    await page.keyboard.press("Escape");
  }
});
