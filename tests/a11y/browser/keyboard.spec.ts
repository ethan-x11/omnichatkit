import { expect, test, type Locator, type Page } from "@playwright/test";
import { button, composer, open, plan, release, send, settle } from "./helpers";

test.use({ reducedMotion: "reduce" });

const holdsFocus = (scope: Locator) => scope.evaluate(node => node.contains(document.activeElement));

async function expectTrap(page: Page, trigger: Locator, dialog: Locator) {
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await settle(page);
  for (const key of ["Tab", "Shift+Tab"]) for (let press = 0; press < 12; press++) {
    await page.keyboard.press(key);
    expect(await holdsFocus(dialog), `${key} ${String(press + 1)}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
}

/** Exactly one item is in the tab order, and it follows the arrow keys. */
async function expectRoving(page: Page, items: Locator, [next, previous]: readonly [string, string]) {
  const count = await items.count();
  expect(count).toBeGreaterThan(1);
  await items.first().focus();
  for (const [key, index] of [[next, 1], [previous, 0], [previous, count - 1], [next, 0], ["End", count - 1], ["Home", 0]] as const) {
    await page.keyboard.press(key);
    await expect(items.nth(index)).toBeFocused();
    expect(await items.evaluateAll(nodes => nodes.map(node => (node as HTMLElement).tabIndex)))
      .toEqual(Array.from({ length: count }, (_, i) => i === index ? 0 : -1));
  }
}

test("modal overlays trap focus, close on Escape and return to their trigger", async ({ page }) => {
  await open(page, { view: "primitives" });
  for (const name of ["Dialog", "Sheet", "Drawer"]) {
    await expectTrap(page, button(page, name), page.getByRole("dialog", { name: "Journey" }));
  }
  await open(page, { view: "catalog" });
  await expectTrap(page, button(page, "Fare terms"), page.getByRole("dialog"));
  for (const display of ["drawer", "sheet"]) {
    await open(page, { display });
    await expectTrap(page, button(page, "Rail assistant").or(button(page, "Open Rail assistant")),
      page.getByRole("dialog", { name: "Rail assistant" }));
  }
});

test("an embedded chat in full screen traps focus, and its history dropdown or search closes first", async ({ page }) => {
  await open(page, { brand: "" });
  await expectTrap(page, button(page, "Full screen"), page.getByRole("dialog", { name: "Rail assistant" }));
  await button(page, "Full screen").press("Enter");
  const list = page.getByRole("dialog", { name: "Sessions" });
  const history = button(page, "Sessions");
  if (await history.getAttribute("aria-haspopup") === "dialog") {
    await history.press("Enter");
    await expect(list).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("searchbox", { name: "Search sessions" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(history).toBeFocused();
  } else {
    const search = page.getByRole("searchbox", { name: "Search sessions" });
    await history.press("Enter");
    await expect(button(page, "Archived")).toBeHidden();
    await expect(history).toBeFocused();
    await button(page, "Search sessions").press("Enter");
    await expect(button(page, "Archived")).toBeVisible();
    await expect(search).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(search).toBeHidden();
    await expect(button(page, "Search sessions")).toBeFocused();
    await page.keyboard.press("Control+k");
    await expect(search).toBeFocused();
    await page.keyboard.press("Escape");
  }
  await expect(button(page, "Exit full screen")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Full screen")).toBeVisible();
});

test("tabs, options, menus and sessions keep one tab stop and follow the arrow keys", async ({ page }) => {
  await open(page, { view: "primitives" });
  await expectRoving(page, page.getByRole("tablist", { name: "Travel" }).getByRole("tab"), ["ArrowRight", "ArrowLeft"]);
  await expectRoving(page, page.getByRole("listbox", { name: "Find station" }).getByRole("option"), ["ArrowDown", "ArrowUp"]);
  await button(page, "Destination").press("Enter");
  await expectRoving(page, page.getByRole("menuitem"), ["ArrowDown", "ArrowUp"]);
  await open(page, { view: "catalog" });
  await expectRoving(page, page.getByRole("tablist").getByRole("tab"), ["ArrowRight", "ArrowLeft"]);
  await open(page);
  const list = page.getByRole("group", { name: "Session list" });
  if (!await list.isVisible()) await button(page, "Sessions").click();
  await expectRoving(page, list.locator('[data-slot="oc-session-title"]'), ["ArrowDown", "ArrowUp"]);
});

test("keyboard focus returns to the composer when a focused chat control disappears", async ({ page }) => {
  // The first message creates a session, which replaces the composer.
  await open(page);
  await send(page, "Fail");
  await expect(page.getByRole("alert")).toHaveCount(1);
  await expect(composer(page)).toBeFocused();
  await open(page);
  await composer(page).fill("Plan");
  await button(page, "Send").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Stop")).toBeVisible();
  await expect(composer(page)).toBeFocused();
  await release(page);
  await button(page, "Stop").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Stop")).toHaveCount(0);
  await expect(composer(page)).toBeFocused();
  for (const [name, reply] of [["Approve", "Reserved 2 seats."], ["Reject", ""]] as const) {
    await send(page, "Reserve");
    await button(page, name).focus();
    await page.keyboard.press("Enter");
    if (reply) await expect(page.getByText(reply)).toBeVisible();
    await expect(page.getByRole("group", { name: "Approve “Reserve seats”?" })).toHaveCount(0);
    await expect(composer(page)).toBeFocused();
  }
  // Regenerate disables itself while the new reply streams.
  await open(page);
  await plan(page);
  await button(page, "Regenerate").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Stop")).toBeVisible();
  await expect(composer(page)).toBeFocused();
});

test("a starter prompt can be sent with the keyboard and hands focus to the composer", async ({ page }) => {
  await open(page, { brand: "" });
  await button(page, "Help").focus();
  const last = button(page, "Book a seat");
  for (let press = 0; press < 20 && !await last.evaluate(node => node === document.activeElement); press++) await page.keyboard.press("Tab");
  await expect(last).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(button(page, "Plan")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button(page, "Stop")).toBeVisible();
  await expect(page.getByRole("group", { name: "Suggestions" })).toHaveCount(0);
  await expect(composer(page)).toBeFocused();
});

test("a new surface opens its tab and takes the focus from the one it replaces", async ({ page }) => {
  await open(page, { canvas: "tabs" });
  const surfaces = page.locator('[data-slot-canvas="tabs"]');
  const tabs = surfaces.getByRole("tab");
  const canvas = page.getByRole("tab", { name: "Canvas" });
  await send(page, "Plan");
  for (let step = 0; step < 3; step++) await release(page);
  await expect(tabs.or(canvas).first()).toBeVisible();
  // Narrow layouts keep the surfaces behind the Canvas tab.
  const narrow = await canvas.isVisible();
  if (narrow) await page.getByRole("tab", { name: "Chat" }).click();
  await send(page, "Plan");
  await release(page);
  await release(page);
  if (narrow) await canvas.click();
  await expect(tabs).toHaveCount(1);
  await button(surfaces, "Show platform").focus();
  await release(page);
  await expect(tabs).toHaveCount(2);
  await expect(tabs.last()).toHaveAttribute("aria-selected", "true");
  await expect(tabs.last()).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.first()).toBeFocused();
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
});

test("leaving message editing returns focus to Edit or the composer", async ({ page }) => {
  await open(page);
  await plan(page);
  const edit = button(page, "Edit");
  for (const leave of ["Escape", "Cancel"]) {
    await edit.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Edit message" })).toBeFocused();
    if (leave === "Cancel") await button(page, leave).focus();
    await page.keyboard.press(leave === "Cancel" ? "Enter" : leave);
    await expect(edit).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await button(page, "Save and send").focus();
  await page.keyboard.press("Enter");
  await expect(composer(page)).toBeFocused();
});

test("pointer users keep their place because focus only moves for the keyboard", async ({ page }) => {
  await open(page);
  await composer(page).fill("Plan");
  await button(page, "Send").click();
  await expect(button(page, "Stop")).toBeVisible();
  await expect(composer(page)).not.toBeFocused();
});

test("a key press counts as keyboard use after focusing a control with the pointer", async ({ page }) => {
  await open(page);
  await send(page, "Reserve");
  await button(page, "Edit arguments").click();
  await button(page, "Reject").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("group", { name: "Approve “Reserve seats”?" })).toHaveCount(0);
  await expect(composer(page)).toBeFocused();
});

test("an A2UI button keeps focus while its action runs", async ({ page }) => {
  await open(page, { view: "catalog" });
  const save = button(page, "Decide later");
  await save.focus();
  await page.keyboard.press("Enter");
  await expect(save).toHaveAttribute("aria-busy", "false");
  await expect(save).toBeFocused();
});

for (const view of ["chat", "catalog", "primitives"]) test(`every ${view} tab stop shows its focus`, async ({ page }) => {
  await open(page, { view, motion: "none" });
  if (view === "chat") await plan(page);
  await page.evaluate(() => { document.body.tabIndex = -1; document.body.focus(); });
  const seen: string[] = [];
  const hidden: string[] = [];
  for (let press = 0; press < 80; press++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate(() => {
      const node = document.activeElement as HTMLElement | null;
      if (!node || node === document.body) return null;
      // Native media controls take several stops inside one element.
      if (node.dataset.visited) return "repeated" as const;
      node.dataset.visited = "true";
      // The ring may sit on the control, its wrapper or a pseudo-element.
      const chain = [node, node.parentElement, node.parentElement?.parentElement].filter(item => !!item);
      const paint = () => chain.map(item => ["", "::before", "::after"].map(pseudo => {
        const { outline, boxShadow, borderColor, backgroundColor, opacity } = getComputedStyle(item, pseudo);
        return [outline, boxShadow, borderColor, backgroundColor, opacity].join();
      }).join()).join();
      const focused = paint();
      node.blur();
      const plain = paint();
      node.focus();
      return { label: node.getAttribute("aria-label") ?? (node.textContent || node.outerHTML).slice(0, 60), visible: focused !== plain };
    });
    if (!stop) break;
    if (stop === "repeated") continue;
    seen.push(stop.label);
    if (!stop.visible) hidden.push(stop.label);
  }
  expect(seen.length).toBeGreaterThan(8);
  expect(hidden).toEqual([]);
});
