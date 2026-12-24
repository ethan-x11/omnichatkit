import { expect, test } from "@playwright/test";
import { converse, displays, openPanel, openStory, themes } from "./chat";

for (const display of displays) for (const theme of themes) {
  test(`${display} matches its ${theme} baseline`, async ({ page }) => {
    await openStory(page, { display, theme });
    if (display !== "embedded") await openPanel(page);
    await converse(page);
    await expect(page).toHaveScreenshot(`${display}-${theme}.png`);
  });
}
