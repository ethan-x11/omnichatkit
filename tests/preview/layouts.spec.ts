import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function preview(page: Page) {
  await page.goto("/v1-preview/layouts");
  const mode = page.getByRole("combobox", { name: "Layout" });
  const dock = page.getByRole("combobox", { name: "Dock" });
  const launch = page.getByRole("button", { name: "Open rail assistant" });
  const panel = page.getByRole("dialog", { name: "Rail assistant" });
  const draft = page.getByLabel("Message", { exact: true });
  return { mode, dock, launch, panel, draft };
}

test("embedded sessions and canvas adapt to the container without losing a draft", async ({ page }) => {
  const { draft } = await preview(page);
  await draft.fill("Bay Point");
  const canvas = page.getByRole("tab", { name: "Canvas" });
  const stage = page.locator('[data-slot="oc-layout"]');
  await stage.evaluate(node => { node.style.width = "min(100%, 767px)"; });
  await canvas.click();
  await page.getByRole("button", { name: "Save trip" }).click();
  await page.getByRole("tab", { name: "Rail assistant" }).click();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Sessions" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(draft).toHaveValue("Bay Point");
  await page.setViewportSize({ width: 1280, height: 900 });
  await stage.evaluate(node => { node.style.width = "1024px"; });
  await expect(canvas).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
  await expect(draft).toHaveValue("Bay Point");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("floating chat changes modality at 768px and keeps the draft across resizing and reopening", async ({ page }) => {
  const { mode, dock, launch, panel, draft } = await preview(page);
  await mode.selectOption("floating");
  await dock.selectOption("left");
  await launch.click();
  await draft.fill("Morning train");
  for (const width of [1024, 1023, 768, 767, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(panel).toHaveAttribute("aria-modal", String(width < 768));
    await expect.poll(() => panel.boundingBox()).toMatchObject(width < 768
      ? { width, height: 900, x: 0, y: 0 }
      : { width: width < 1024 ? 400 : 420, height: width < 1024 ? 600 : 640, x: 20 });
    await expect(draft).toHaveValue("Morning train");
  }
  await page.keyboard.press("Escape");
  await expect(launch).toBeFocused();
  await launch.click();
  await expect(draft).toHaveValue("Morning train");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("drawer and sheet trap focus and align with each edge", async ({ page }) => {
  const { mode, dock, launch, panel, draft } = await preview(page);
  for (const layout of ["drawer", "sheet"]) {
    await mode.selectOption(layout);
    for (const edge of ["top", "bottom", "left", "right"]) {
      await dock.selectOption(edge);
      await launch.click();
      await expect(panel).toHaveAttribute("aria-modal", "true");
      const box = await panel.boundingBox();
      const viewport = page.viewportSize();
      if (!box || !viewport) throw new Error("Panel geometry unavailable");
      const vertical = edge === "top" || edge === "bottom";
      expect(vertical ? box.width : box.height).toBe(vertical ? viewport.width : viewport.height);
      expect(vertical ? box.y : box.x).toBe(edge === "right" ? viewport.width - box.width :
        edge === "bottom" ? viewport.height - box.height : 0);
      // Full screen, or Close where a narrow side panel leaves that icon out.
      const first = panel.getByRole("button").first();
      await first.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(draft).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(first).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(launch).toBeFocused();
    }
  }
});

test("inline panes share space with an interactive host down to a 768px container", async ({ page }) => {
  const { mode, dock, launch, panel, draft } = await preview(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  const container = page.locator('[data-slot="oc-layout"]');
  const host = page.locator('[data-slot="oc-layout-host"]');
  for (const layout of ["inline-drawer", "inline-sheet"]) {
    await mode.selectOption(layout);
    for (const edge of ["left", "right", "top", "bottom"]) {
      await dock.selectOption(edge);
      await container.evaluate(node => { node.style.width = "768px"; });
      await launch.click();
      await expect(panel).toHaveAttribute("aria-modal", "false");
      const a = await host.boundingBox();
      const b = await panel.boundingBox();
      if (!a || !b) throw new Error("Missing layout pane");
      const distance = edge === "left" ? a.x - b.x - b.width : edge === "right" ? b.x - a.x - a.width :
        edge === "top" ? a.y - b.y - b.height : b.y - a.y - a.height;
      expect(Math.abs(distance)).toBeLessThan(1);
      await host.getByRole("button", { name: /Save/ }).click();
      await draft.fill(edge);
      await container.evaluate(node => { node.style.width = "767px"; });
      await expect(panel).toHaveAttribute("aria-modal", "true");
      await expect(draft).toHaveValue(edge);
      await page.keyboard.press("Escape");
      await expect(launch).toBeFocused();
    }
  }
});
