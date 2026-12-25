import { expect, test, type Page } from "@playwright/test";
import { themes } from "./chat";

async function openSurface(page: Page, args: Record<string, string | number>) {
  const query = Object.entries(args).map(pair => pair.join(":")).join(";");
  await page.goto("/iframe.html?id=a2ui-basic-catalog--surfaces&viewMode=story&args=" + query);
  await expect(page.locator("[data-a2ui]").first()).toBeVisible();
}

for (const theme of themes) {
  test(`the catalog matches its ${theme} baseline`, async ({ page }) => {
    await openSurface(page, { theme });
    await expect(page.getByRole("img", { name: "Harbour at dusk" })).toBeVisible();
    // The browser draws the inside of its own players, and shows a spinner while they load.
    await expect(page).toHaveScreenshot(`a2ui-${theme}.png`, { fullPage: true, mask: [page.locator("audio, video")] });
  });
}

/** A selector, a property the library sets, and a value it never uses. */
const overrides: [string, string, string][] = [
  ['[data-a2ui="Text"] h3', "font-size", "41px"],
  ['[data-a2ui="Text"][data-variant="caption"]', "font-size", "9px"],
  ['[data-a2ui="Text"] code', "padding-left", "11px"],
  ['[data-a2ui="Image"]', "width", "77px"],
  ['[data-slot="oc-catalog-image"]', "object-fit", "scale-down"],
  ['[data-a2ui="Icon"]', "width", "31px"],
  ['[data-a2ui="Video"]', "border-radius", "3px"],
  ['[data-a2ui="AudioPlayer"]', "padding-top", "3px"],
  ['[data-slot="oc-audio-title"]', "font-size", "9px"],
  ['[data-slot="oc-audio-player"]', "height", "61px"],
  ['[data-a2ui="Row"]', "column-gap", "3px"],
  ['[data-a2ui="Column"]', "row-gap", "3px"],
  ['[data-a2ui="Row"] > [data-slot="oc-item"]', "min-width", "3px"],
  ['[data-a2ui="List"]', "max-height", "61px"],
  ['[data-slot="oc-list-item"]', "padding-top", "3px"],
  ['[data-a2ui="Card"]', "border-radius", "3px"],
  ['[data-a2ui="Card"]', "box-shadow", "none"],
  ['[data-a2ui="Tabs"] [role="tablist"]', "column-gap", "33px"],
  ['[data-a2ui="Tabs"] [role="tab"]', "font-size", "9px"],
  ['[data-a2ui="Tabs"] [role="tabpanel"]', "padding-top", "33px"],
  ['[data-slot="oc-tab-indicator"]', "height", "9px"],
  ['[data-a2ui="Divider"]', "height", "7px"],
  ['[data-a2ui="Button"]', "border-radius", "3px"],
  ['[data-slot="oc-field-label"]', "font-weight", "900"],
  ['[data-slot="oc-field-error"]', "font-size", "9px"],
  ['[data-a2ui="TextField"] input', "height", "61px"],
  ['[data-a2ui="TextField"] textarea', "min-height", "161px"],
  ['[data-a2ui="DateTimeInput"] input', "border-radius", "3px"],
  ['[data-a2ui="ChoicePicker"] legend', "font-weight", "900"],
  ['[data-a2ui="ChoicePicker"] [type="search"]', "border-radius", "3px"],
  ['[data-slot="oc-options"]', "column-gap", "33px"],
  ['[data-slot="oc-choice"]', "column-gap", "33px"],
  ['[data-a2ui="ChoicePicker"] [type="radio"]', "border-radius", "3px"],
  ['[data-a2ui="CheckBox"] input', "width", "33px"],
  ['[data-a2ui="Slider"] input', "height", "61px"],
  ['[data-a2ui="ModalTrigger"]', "min-height", "61px"],
  ['[data-a2ui="Modal"]', "border-radius", "3px"],
  ['[data-slot="oc-modal-content"]', "padding-top", "33px"],
];

test("unlayered host CSS overrides every component without !important", async ({ page }) => {
  await openSurface(page, {});
  await page.getByRole("button", { name: "Fare rules" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const read = () => page.evaluate(rules => rules.map(([selector, property]) => {
    const element = document.querySelector(selector);
    return element ? getComputedStyle(element).getPropertyValue(property) : "missing";
  }), overrides);
  const before = await read();
  await page.addStyleTag({ content: overrides.map(([selector, property, value]) => `${selector} { ${property}: ${value} }`).join("\n") });
  const after = await read();
  for (const [index, [selector, property, value]] of overrides.entries()) {
    expect.soft(before[index], `${selector} should not start at the override`).not.toBe(value);
    expect.soft(after[index], `${selector} ${property}`).toBe(value);
  }
});

test("theme variables restyle surfaces and turn inferred emphasis off", async ({ page }) => {
  await openSurface(page, {});
  const card = page.locator('[data-a2ui="Card"]').first();
  const name = page.getByText("Coach B, seat 12A");
  await expect(name).toHaveCSS("font-weight", "600");
  await page.addStyleTag({ content: `[data-omnichat-root] {
    --oc-a2ui-card-radius: 3px; --oc-a2ui-card-padding: 5px; --oc-a2ui-card-bg: rgb(1, 2, 3); --oc-a2ui-title-weight: inherit;
  }` });
  await expect(card).toHaveCSS("border-radius", "3px");
  await expect(card).toHaveCSS("padding", "5px");
  await expect(card).toHaveCSS("background-color", "rgb(1, 2, 3)");
  await expect(name).toHaveCSS("font-weight", "400");
});

test("headings, lists and media keep their look under a Tailwind reset", async ({ page }) => {
  await openSurface(page, {});
  const read = () => page.evaluate(() => ["h3", "legend", "fieldset", "video", "button", "input", "textarea"].map(name => {
    const element = document.querySelector(`[data-a2ui="Card"] ${name}`);
    if (!element) return name + " missing";
    const { fontSize, fontWeight, margin, padding, borderTopWidth, display } = getComputedStyle(element);
    return [name, fontSize, fontWeight, margin, padding, borderTopWidth, display].join(" ");
  }));
  const plain = await read();
  // The order that the theming guide asks for: the reset first, then this library.
  await page.addInitScript(() => {
    const reset = document.createElement("style");
    reset.textContent = `@layer theme, base, omnichat, components, utilities;
      @layer base {
        *, ::before, ::after { box-sizing: border-box; margin: 0; padding: 0; border: 0 solid; }
        h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; }
        button, input, select, optgroup, textarea { font: inherit; color: inherit; background-color: transparent; border-radius: 0; }
        img, svg, video, audio { display: block; vertical-align: middle; }
        img, video { max-width: 100%; height: auto; }
      }`;
    new MutationObserver((_, observer) => {
      if (!document.querySelector("head")) return;
      document.head.prepend(reset);
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await openSurface(page, {});
  expect(await read()).toEqual(plain);
});

test("surfaces adapt to the width of their column, not the window", async ({ page }) => {
  // About the space inside a chat bubble on a 320 px phone, a chat panel, and a wide page.
  for (const width of [288, 400, 900]) {
    await openSurface(page, { surface: "dense", width });
    const outside = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("[data-a2ui]")).filter(element => {
      const parent = element.parentElement?.closest('[data-a2ui="Card"]') ?? document.querySelector("main");
      const box = element.getBoundingClientRect();
      return !parent || box.right > parent.getBoundingClientRect().right + 1 || box.width === 0;
    }).map(element => `${element.dataset.a2ui ?? ""}: ${element.textContent}`));
    expect(outside, `at ${String(width)} px`).toEqual([]);
    const [divider, column] = await page.evaluate(() => {
      const line = document.querySelector<HTMLElement>('[data-a2ui="Divider"]');
      return [line?.offsetWidth, line?.closest<HTMLElement>('[data-a2ui="Column"]')?.offsetWidth];
    });
    expect(divider).toBe(column);
  }
});
