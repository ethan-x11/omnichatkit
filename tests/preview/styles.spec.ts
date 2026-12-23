import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const library = readFileSync("temp/preview-project/frontend/.yalc/omnichatkit/dist/styles.css", "utf8");

test("the linked stylesheet is standalone, scoped and overridable by earlier host CSS", async ({ page }) => {
  expect(library).not.toMatch(/@import|@theme|@tailwind/);
  await page.setContent(`
    <style>
      body { font: 18px/2 monospace; color: maroon; }
      .override { --oc-bg: papayawhip; --oc-fg: navy; }
    </style>
    <h1>Host heading</h1>
    <div id="host"><span>Host content</span></div>
    <div data-omnichat-root id="chat"><span>Scoped content</span><button>Reply</button></div>
    <div data-omnichat-root class="override"><span>Host override</span></div>
  `);
  const hostSnapshot = () => page.evaluate(() => ["html", "body", "h1", "#host", "#host span"].map(selector => {
    const node = document.querySelector(selector);
    if (!node) throw new Error("Missing host sample");
    const css = getComputedStyle(node);
    return [css.boxSizing, css.font, css.color, css.backgroundColor, css.margin, css.padding, css.getPropertyValue("--oc-bg")];
  }));
  const before = await hostSnapshot();
  await page.addStyleTag({ content: library });
  expect(await hostSnapshot()).toEqual(before);
  const chat = page.locator("#chat");
  await expect(chat).toHaveCSS("box-sizing", "border-box");
  await expect(chat.locator("span")).toHaveCSS("box-sizing", "border-box");
  await expect(chat.locator("button")).toHaveCSS("font-family", /system-ui/);
  await expect(chat).toHaveCSS("background-color", /^oklch\(/);
  await expect(chat).toHaveCSS("color", /^oklch\(/);
  await expect(page.locator(".override")).toHaveCSS("background-color", "rgb(255, 239, 213)");
  await expect(page.locator(".override span")).toHaveCSS("color", "rgb(0, 0, 128)");
});
