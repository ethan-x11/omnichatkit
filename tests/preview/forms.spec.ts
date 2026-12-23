import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const route = "/v2-ui-lab/forms";

test("forms in all themes have distinct names and pass accessibility checks", async ({ page }) => {
  await page.goto(route);
  for (const theme of ["light", "dark", "high contrast"]) {
    const form = page.getByRole("form", { name: "Trip preferences, " + theme, exact: true });
    await expect(form).toBeVisible();
    const button = form.getByRole("button", { name: "Apply preferences" });
    const color = await button.evaluate(node => getComputedStyle(node).color);
    await expect(button.locator("span")).toHaveCSS("color", color);
    await expect(button.locator("svg")).toHaveCSS("color", color);
    await expect(button.locator("svg")).toHaveCSS("stroke", color);
    const contrast = await button.evaluate(node => {
      // Resolve both Lab and OKLCH through the browser's sRGB canvas.
      const context = document.createElement("canvas").getContext("2d");
      if (!context) throw new Error("Missing canvas context");
      function luminance(css: string, ctx: CanvasRenderingContext2D) {
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [red, green, blue] = Array.from(ctx.getImageData(0, 0, 1, 1).data, byte => {
          const value = byte / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        });
        if (red === undefined || green === undefined || blue === undefined) throw new Error("Missing RGB channels");
        return .2126 * red + .7152 * green + .0722 * blue;
      }
      const style = getComputedStyle(node);
      const fg = luminance(style.color, context);
      const bg = luminance(style.backgroundColor, context);
      return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(item => item.id)).toEqual([]);
});

test("preferences respond to keyboard input, validate and reset independently", async ({ page }) => {
  await page.goto("/v2-ui-lab");
  await page.getByRole("link", { name: "Forms" }).click();
  await expect(page).toHaveURL(route);
  const dark = page.getByRole("region", { name: "Dark", exact: true });
  const passenger = dark.getByLabel("Passenger name");
  const submit = dark.getByRole("button", { name: "Apply preferences" });
  await passenger.fill("");
  await submit.click();
  await expect(passenger).toBeFocused();
  await passenger.fill("Alex");
  await dark.getByRole("combobox").selectOption("Aisle");
  await dark.getByLabel("Travel notes").fill("Near the exit");
  await page.keyboard.press("Tab");
  const toggle = dark.getByRole("switch");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");
  await toggle.press("Space");
  const slider = dark.getByRole("slider");
  await expect(slider).toBeDisabled();
  await toggle.press("Space");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("35");
  await dark.getByRole("checkbox").check();
  await submit.click();
  await expect(dark.getByText("Preferences applied")).toBeVisible();
  await expect(page.getByRole("button", { name: "Apply preferences" })).toHaveCount(2);
  await dark.getByRole("button", { name: "Reset preferences" }).click();
  await expect(passenger).toHaveValue("Aiko Tanaka");
  await expect(dark.getByRole("combobox")).toHaveValue("Window");
  await expect(dark.getByLabel("Travel notes")).toHaveValue("");
  await expect(slider).toHaveValue("30");
  await expect(dark.getByRole("checkbox")).not.toBeChecked();
  await expect(submit).toBeVisible();
});
