import type { Locator } from "@playwright/test";

export function renderedContrast(element: Locator, property: "color" | "borderTopColor" = "color") {
  return element.evaluate((node, channel) => {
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
    const fg = luminance(style[channel], context);
    const bg = luminance(style.backgroundColor, context);
    return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
  }, property);
}
