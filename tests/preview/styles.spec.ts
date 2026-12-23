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

type RGB = [number, number, number];

function luminance(rgb: RGB) {
  const [r, g, b] = rgb.map(channel => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first: RGB, second: RGB) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// APCA-W3 0.0.98G-4g, Andrew Somers. https://apcaw3.myndex.com/docs/APCA-W3-LaTeX.html
function lightnessContrast(text: RGB, surface: RGB) {
  function brightness([r, g, b]: RGB) {
    const y = 0.2126729 * (r / 255) ** 2.4 + 0.7151522 * (g / 255) ** 2.4 + 0.072175 * (b / 255) ** 2.4;
    return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
  }
  const fg = brightness(text);
  const bg = brightness(surface);
  const difference = bg > fg ? bg ** 0.56 - fg ** 0.57 : bg ** 0.65 - fg ** 0.62;
  const scaled = difference * 1.14;
  return Math.abs(scaled) < 0.1 ? 0 : (scaled - Math.sign(scaled) * 0.027) * 100;
}

test("linked theme colors meet contrast targets on rendered sRGB surfaces", async ({ page }) => {
  await page.setContent(`
    <div data-omnichat-root data-theme="dark">
      <div data-omnichat-root data-theme="light"></div>
      <div data-omnichat-root data-theme="high-contrast"></div>
      <div data-omnichat-root></div>
    </div>
  `);
  await page.addStyleTag({ content: library });
  const palettes = await page.locator("[data-omnichat-root]").evaluateAll(nodes => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("No canvas context");
    return nodes.map(node => {
      const style = getComputedStyle(node);
      const color = (name: string) => {
        const value = style.getPropertyValue("--oc-" + name).trim();
        if (!CSS.supports("color", value)) throw new Error("Invalid color for " + name);
        return value;
      };
      // Composite translucent focus rings over the actual surface before measuring.
      const pixel = (name: string, background = "bg"): RGB => {
        ctx.fillStyle = color(background);
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = color(name);
        ctx.fillRect(0, 0, 1, 1);
        const { data } = ctx.getImageData(0, 0, 1, 1);
        return [Number(data[0]), Number(data[1]), Number(data[2])];
      };
      return {
        theme: node.getAttribute("data-theme"),
        colorScheme: style.colorScheme,
        fg: pixel("fg"), accent: pixel("accent"), label: pixel("accent-fg"),
        surfaces: [
          "bg", "surface", "surface-raised", "bubble-user-bg", "bubble-assistant-bg",
          "tool-surface", "reasoning-surface", "a2ui-card-bg", "a2ui-card-nested-bg",
        ].map(name => ({
          name, bg: pixel(name), fg: pixel("fg", name),
          pairs: ["border", "ring", "fg-muted", "destructive", "warning", "success"].map(token => ({
            token, rgb: pixel(token, name),
          })),
        })),
      };
    });
  });
  const [dark, light, high, fallback] = palettes;
  expect(fallback?.surfaces).toEqual(light?.surfaces);
  expect(dark?.surfaces).not.toEqual(light?.surfaces);
  expect(high?.surfaces).not.toEqual(dark?.surfaces);
  for (const { theme, colorScheme, fg, accent, label, surfaces } of palettes) {
    const darkBackground = theme === "dark" || theme === "high-contrast";
    expect(colorScheme).toBe(darkBackground ? "dark" : "light");
    expect(contrast(accent, fg), String(theme) + " accent / fg").toBeGreaterThanOrEqual(4.5);
    expect(contrast(accent, label), String(theme) + " accent / label").toBeGreaterThanOrEqual(7);
    for (const surface of surfaces) {
      const context = String(theme) + " " + surface.name;
      expect(contrast(surface.fg, surface.bg), context).toBeGreaterThanOrEqual(12);
      const lc = lightnessContrast(surface.fg, surface.bg);
      expect(darkBackground ? -lc : lc, context).toBeGreaterThanOrEqual(90);
      for (const { token, rgb } of surface.pairs) {
        const target = token === "border" || token === "ring" ? 3 : 4.5;
        expect(contrast(rgb, surface.bg), context + " / " + token).toBeGreaterThanOrEqual(target);
      }
    }
  }
});
