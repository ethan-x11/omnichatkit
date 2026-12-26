import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { compile } from "tailwindcss";
import { converse, openStory, themes } from "./chat";

test("tool rows never break inside a word or leave their frame", async ({ page }) => {
  await page.goto("/iframe.html?id=chat-tools--names&viewMode=story");
  await expect(page.getByRole("button", { name: "Activity · 1.4 s 4 tool calls" })).toHaveCount(4);
  const rows = page.locator('[data-slot="oc-tool-header"]:has([data-slot="oc-tool-title"])');
  await expect(rows).toHaveCount(48);
  // A check needs no word beside it, but assistive technology still hears one.
  await expect(page.getByRole("button", { name: "Get weather data 1.4 s Complete", exact: true })).toHaveCount(8);
  const problems = () => rows.evaluateAll(nodes => nodes.flatMap(node => {
    const row = `${node.closest("[data-width]")?.getAttribute("data-width") ?? ""}: ${node.textContent}`;
    const frame = node.getBoundingClientRect();
    const found: string[] = [];
    const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      // Clipped to one pixel for assistive technology.
      if (text.parentElement?.closest('[data-slot="oc-tool-quiet"]')) continue;
      for (const { 0: word, index } of (text.textContent ?? "").matchAll(/[A-Z]?[a-z]+|\d[\d.]* m?s/g)) {
        const range = document.createRange();
        range.setStart(text, index);
        range.setEnd(text, index + word.length);
        const rects = Array.from(range.getClientRects());
        if (new Set(rects.map(rect => Math.round(rect.top))).size > 1) found.push(`${row} breaks ${word}`);
        if (rects.some(rect => rect.top < frame.top || rect.bottom > frame.bottom)) found.push(`${row} spills ${word}`);
      }
    }
    return node.scrollWidth > node.clientWidth ? [...found, `${row} is too wide`] : found;
  }));
  await expect.poll(problems).toEqual([]);
});

for (const theme of themes) {
  test(`every state of the steps, thinking and approvals in the ${theme} theme`, async ({ page }, { project }) => {
    test.skip(project.name !== "chromium-1280", "The story sets its own widths.");
    await page.goto("/iframe.html?id=chat-tools--activity&viewMode=story&args=theme:" + theme);
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(3);
    await expect(page).toHaveScreenshot(`tools-${theme}.png`, { fullPage: true });
  });
}

test("the arrows of a JSON tree stay beside their labels in an app with Tailwind's reset", async ({ page }) => {
  const reset = readFileSync("node_modules/tailwindcss/preflight.css", "utf8");
  const tailwind = await compile(`@layer base, omnichat;\n@layer base {\n${reset}\n}`);
  // The first styles on a page decide the order of its layers. Hosts put the reset below the library.
  await page.route("**/iframe.html*", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace("<head>", `<head><style>${tailwind.build([])}</style>`) });
  });
  await openStory(page, {});
  await converse(page);
  await page.getByRole("button", { name: /^Search trains/ }).click();
  const toggle = page.getByRole("button", { name: "{ 1 item }" });
  for (const expanded of ["true", "false"]) {
    await expect(toggle).toHaveAttribute("aria-expanded", expanded);
    const { host, arrow, label } = await toggle.locator("svg").evaluate(icon => {
      const copy = document.body.appendChild(icon.cloneNode() as Element);
      const { display } = getComputedStyle(copy);
      copy.remove();
      const text = document.createRange();
      text.setStartAfter(icon);
      text.setEndAfter(icon.nextSibling ?? icon);
      const box = icon.getBoundingClientRect();
      const { top, bottom, left } = text.getBoundingClientRect();
      return { host: display, arrow: { middle: box.top + box.height / 2, right: box.right }, label: { top, bottom, left } };
    });
    // The host's own icons show that the reset is active.
    expect(host).toBe("block");
    expect(arrow.middle).toBeGreaterThan(label.top);
    expect(arrow.middle).toBeLessThan(label.bottom);
    expect(arrow.right).toBeLessThanOrEqual(label.left);
    await toggle.click();
  }
});
