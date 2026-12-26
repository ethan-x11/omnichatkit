import { expect, test } from "@playwright/test";
import { audit, button, open, plan, release, send, themes } from "./helpers";

for (const theme of themes) {
  test(`${theme} chat has no violations while streaming, reviewing or recovering`, async ({ page }) => {
    await open(page, { theme });
    await audit(page);
    await send(page, "Plan");
    await expect(page.getByRole("status", { name: "Assistant is typing" })).toBeVisible();
    await audit(page);
    await release(page);
    await expect(button(page, /^Comparing the morning trains/)).toBeVisible();
    await audit(page);
    await release(page);
    await expect(button(page, /^Activity 2 tool calls · 2 running/)).toBeVisible();
    await audit(page);
    await release(page);
    // The failed call keeps the list open.
    await button(page, /^Fares/).click();
    await button(page, /^Seats/).click();
    await button(page, /Thought/).click();
    await audit(page);
    // Message actions accept a pointer once their message is hovered.
    await page.getByRole("article", { name: "You" }).hover();
    await button(page, "Edit").click();
    await audit(page);
    await button(page, "Cancel").click();
    await send(page, "Reserve");
    await button(page, "Edit arguments").click();
    await audit(page);
    await button(page, "Reject").click();
    await expect(page.getByRole("group", { name: "Approve “Reserve seats”?" })).toHaveCount(0);
    await send(page, "Fail");
    await expect(page.locator('[data-slot="oc-composer"]').getByRole("alert")).toBeVisible();
    await audit(page);
  });

  test(`${theme} session and model panels have no violations`, async ({ page }) => {
    await open(page, { theme });
    await button(page, "Fast rail").click();
    await expect(page.getByRole("listbox", { name: "Search models" }).getByRole("option")).toHaveCount(2);
    await audit(page);
    await page.keyboard.press("Escape");
    const list = page.getByRole("group", { name: "Session list" });
    if (!await list.isVisible()) await button(page, "Sessions").click();
    await list.getByRole("button", { name: "Lakeside weekend", exact: true }).press("F2");
    await audit(page);
    await page.keyboard.press("Escape");
    await button(list, "Actions for Lakeside weekend").click();
    await audit(page);
    await button(page, "Delete").click();
    await expect(page.getByRole("dialog", { name: "Delete this session?" })).toBeVisible();
    await audit(page);
    await button(page, "Delete session").click();
    await expect(button(page, "Undo")).toBeVisible();
    await audit(page);
    const search = page.getByRole("searchbox", { name: "Search sessions" });
    // The sidebar of a wide chat keeps the field behind an icon.
    if (!await search.isVisible()) await button(page, "Search sessions").click();
    await search.fill("nowhere");
    await expect(button(page, "Clear search")).toBeVisible();
    await audit(page);
  });

  test(`${theme} layouts have no violations when open`, async ({ page }) => {
    for (const display of ["floating", "drawer", "sheet", "inline-drawer", "inline-sheet"]) {
      await open(page, { theme, display });
      await audit(page);
      await button(page, "Open Rail assistant").or(button(page, "Rail assistant")).click();
      await expect(page.getByRole("dialog", { name: "Rail assistant" })).toBeVisible();
      await audit(page);
    }
    for (const canvas of ["docked", "tabs"]) {
      await open(page, { theme, canvas });
      await send(page, "Plan");
      for (let step = 0; step < 3; step++) await release(page);
      const tab = page.getByRole("tab", { name: "Canvas" });
      await expect(tab.or(button(page, "Show platform")).first()).toBeVisible();
      if (await tab.isVisible()) await tab.click();
      await audit(page);
    }
  });

  test(`${theme} branded chat has no violations`, async ({ page }) => {
    for (const display of ["embedded", "floating"]) {
      await open(page, { theme, display, brand: "" });
      if (display === "floating") {
        await audit(page);
        await button(page, "Open Rail assistant").click();
      }
      await expect(page.getByRole("group", { name: "Suggestions" })).toBeVisible();
      await audit(page);
      await button(page, "Plan").click();
      await expect(page.getByRole("status", { name: "Rail assistant is typing" })).toBeVisible();
      for (let step = 0; step < 3; step++) await release(page);
      await expect(button(page, "Show platform")).toBeVisible();
      await expect(page.getByRole("article", { name: "Sam" })).toBeVisible();
      await audit(page);
    }
  });

  test(`${theme} header icons, history dropdown and full screen have no violations`, async ({ page }) => {
    for (const display of ["embedded", "drawer"]) {
      await open(page, { theme, display, brand: "" });
      if (display === "drawer") await button(page, "Open Rail assistant").click();
      // This leaves a strip of icons beside a wide chat, and opens the dropdown in a narrow one.
      await button(page, "Sessions").click();
      await audit(page);
      await button(page, "Sessions").click();
      await button(page, "Full screen").click();
      await expect(button(page, "Exit full screen")).toBeVisible();
      await audit(page);
    }
  });

  test(`${theme} Basic Catalog has no violations with failed checks and an open modal`, async ({ page }) => {
    await open(page, { theme, view: "catalog" });
    await expect(page.getByText("Enter a passenger name")).toBeVisible();
    await expect(page.locator('[data-slot="oc-tabs"]')).toBeVisible();
    await audit(page);
    await page.getByRole("searchbox", { name: "Filter Seat" }).fill("none");
    await expect(page.getByText("No matches")).toBeVisible();
    await audit(page);
    await button(page, "Fare terms").click();
    await expect(page.getByText("Refundable until departure.")).toBeVisible();
    await audit(page);
  });

  test(`${theme} primitives have no violations with each overlay open`, async ({ page }) => {
    await open(page, { theme, view: "primitives" });
    await expect(page.getByRole("table")).toBeVisible();
    await audit(page);
    for (const name of ["Dialog", "Sheet", "Drawer", "Popover", "Destination"]) {
      await button(page, name).click();
      await expect(page.getByRole(name === "Destination" ? "menu" : "dialog")).toBeVisible();
      await audit(page);
      await page.keyboard.press("Escape");
    }
    await button(page, "Tooltip").focus();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await audit(page);
  });
}

test("history, approvals and rich replies have no violations together", async ({ page }) => {
  await open(page);
  await plan(page);
  await send(page, "Reserve");
  await button(page, "Approve").click();
  await expect(page.getByText("Reserved 2 seats.")).toBeVisible();
  await audit(page);
});
