import { expect, test } from "@playwright/test";

test("tool rows never break inside a word or leave their frame", async ({ page }) => {
  await page.goto("/iframe.html?id=chat-tools--names&viewMode=story");
  const groups = page.getByRole("button", { name: "Finished 4 tools" });
  await expect(groups).toHaveCount(4);
  for (const group of await groups.all()) await group.click();
  const rows = page.locator('[data-slot="oc-tool-header"]:has([data-slot="oc-tool-title"])');
  await expect(rows).toHaveCount(48);
  // The name stays one word for assistive technology.
  await expect(page.getByRole("button", { name: "get_weather_data Complete 1355ms", exact: true })).toHaveCount(8);
  const problems = () => rows.evaluateAll(nodes => nodes.flatMap(node => {
    const row = `${node.closest("[data-width]")?.getAttribute("data-width") ?? ""}: ${node.textContent}`;
    const frame = node.getBoundingClientRect();
    const found: string[] = [];
    const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = texts.nextNode(); text; text = texts.nextNode()) {
      for (const { 0: word, index } of (text.textContent ?? "").matchAll(/[A-Z]?[a-z]+_?|\d+ms/g)) {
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
