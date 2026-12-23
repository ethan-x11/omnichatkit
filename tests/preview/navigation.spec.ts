import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const route = "/v2-ui-lab/navigation";

test("each train route has a distinct name, scrolls by keyboard and passes accessibility checks", async ({ page }) => {
  await page.goto(route);
  for (const name of ["light", "dark", "high contrast"]) {
    const area = page.getByRole("region", { name: "Train stops, " + name, exact: true });
    await expect(area).toBeVisible();
    await area.press("End");
    await expect.poll(() => area.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
});

test("keyboard commands filter stations, restore focus and preserve independent tab state", async ({ page }) => {
  await page.goto("/v2-ui-lab");
  await page.getByRole("link", { name: "Navigation", exact: true }).click();
  await expect(page).toHaveURL(route);
  const region = page.getByRole("region", { name: "Dark", exact: true });
  const trip = region.getByRole("tab", { name: "Route" });
  const find = region.getByRole("tab", { name: "Find stop" });
  await trip.press("ArrowRight");
  await expect(find).toBeFocused();
  await expect(find).toHaveAttribute("aria-selected", "true");
  await expect(trip).toHaveAttribute("tabindex", "-1");
  const search = region.getByRole("searchbox");
  await search.fill("missing");
  await expect(region.getByRole("status")).toHaveText("No matching stations");
  await search.press("Escape");
  await search.fill("YO");
  await expect(region.getByRole("option")).toHaveCount(3);
  await search.press("ArrowDown");
  await page.keyboard.press("End");
  const option = region.getByRole("option", { name: "Kyoto" });
  await expect(option).toBeFocused();
  await expect(option).toHaveAttribute("tabindex", "0");
  expect((await new AxeBuilder({ page }).analyze()).violations.map(item => item.id)).toEqual([]);
  await page.keyboard.press("Enter");
  const stop = region.getByRole("button", { name: /Kyoto 11:08/ });
  await expect(stop).toBeFocused();
  await expect(stop).toBeInViewport();
  await expect(page.getByRole("button", { name: "Tokyo station" })).toHaveCount(2);
  const details = region.getByRole("button", { name: "Kyoto station" });
  await details.press("Space");
  await expect(region.getByText(/Hachijo Exit/)).toBeVisible();
  await details.press("Enter");
  await expect(region.getByText(/Hachijo Exit/)).toBeHidden();
  await find.click();
  await expect(search).toHaveValue("YO");
});

test("trip menu supports selection, Escape, Tab and outside dismissal", async ({ page }) => {
  await page.goto(route);
  const region = page.getByRole("region", { name: "High contrast", exact: true });
  const trigger = region.getByRole("button", { name: "Trip menu" });
  const menu = region.getByRole("menu");
  await trigger.press("ArrowUp");
  await expect(menu.getByRole("menuitem", { name: "Reset trip" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: "Save trip" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press("j");
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(region.getByRole("button", { name: "Kyoto station" })).toBeVisible();
  await trigger.click();
  await page.keyboard.press("Tab");
  await expect(menu).toHaveCount(0);
  await expect(region.getByRole("tab", { selected: true })).toBeFocused();
  await trigger.click();
  await page.getByRole("button", { name: "Violet", exact: true }).click();
  await expect(menu).toHaveCount(0);
});
