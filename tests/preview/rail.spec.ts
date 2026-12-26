import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";

const button = (panel: Locator, name: string) => panel.getByRole("button", { name, exact: true });

async function request(panel: Locator, seats: number) {
  const composer = panel.getByRole("textbox", { name: "Message", exact: true });
  await composer.fill(`Reserve ${String(seats)} seats`);
  await composer.press("Enter");
}

test("the two embedded chats isolate pending decisions, streamed replies and A2UI actions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/v1-preview");
  const morning = page.getByRole("region", { name: "Coastal Express", exact: true });
  const evening = page.getByRole("region", { name: "Moonlight Limited", exact: true });
  await expect(morning.getByRole("region", { name: "Coastal Express messages" })).toBeVisible();
  await expect(evening.getByRole("region", { name: "Moonlight Limited messages" })).toBeVisible();
  await request(morning, 2);
  await request(evening, 1);
  await expect(button(evening, "Approve")).toBeVisible();
  await button(morning, "Edit arguments").press("Enter");
  await morning.getByLabel("Tool arguments").fill('{"seats":3}');
  await button(morning, "Approve edits").click();
  await expect(morning).toContainText("Reserved 3 seats on the 08:40 Coastal Express.");
  const thought = morning.getByRole("button", { name: /Thought for/ });
  await thought.click();
  await expect(morning.getByText("Checking availability on the Coastal Express.")).toBeVisible();
  await button(morning, "Show platform").press("Enter");
  await expect(morning).toContainText("Platform 6 · Central Station");
  await expect(button(evening, "Approve")).toBeVisible();
  await expect(evening).not.toContainText("Platform 6");
  await button(evening, "Reject").click();
  await expect(evening).toContainText("No seats were reserved.");
  await expect(button(evening, "Show platform")).toHaveCount(0);
  await request(evening, 1);
  await button(evening, "Approve").click();
  await button(evening, "Show platform").click();
  await expect(evening).toContainText("Reserved 1 seat on the 19:15 Moonlight Limited.");
  await expect(evening).toContainText("Platform 3 · Central Station");
  await expect(morning).not.toContainText("Moonlight Limited");
  await expect(morning).toContainText("Platform 6 · Central Station");
  expect((await new AxeBuilder({ page }).analyze()).violations.map(issue => issue.id)).toEqual([]);
  expect(errors).toEqual([]);
});

test("the same chat works across all six layouts and keeps its history", async ({ page }) => {
  await page.goto("/v1-preview");
  const controls = page.getByRole("group", { name: "Chat layout" });
  const panel = page.getByRole("dialog", { name: "Coastal Express" });
  const morning = page.getByRole("region", { name: "Coastal Express", exact: true });
  await request(morning, 5);
  await expect(morning).toContainText("Choose between 1 and 4 seats.");
  for (const name of ["Floating", "Drawer", "Sheet", "Inline drawer", "Inline sheet"]) {
    await button(controls, name).click();
    await button(morning, "Open Coastal Express").press("Enter");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Choose between 1 and 4 seats.");
    await expect(panel.getByRole("textbox", { name: "Message" })).toBeEditable();
    if (name === "Inline drawer") {
      await request(panel, 4);
      const review = panel.getByRole("group", { name: "Approve “Reserve seats”?" });
      await expect(review).toBeVisible();
      expect(await review.evaluate(node => [node, ...node.querySelectorAll("[tabindex]")].every(
        element => element.scrollHeight <= element.clientHeight && element.scrollWidth <= element.clientWidth,
      ))).toBe(true);
      await button(panel, "Approve").click();
      await button(panel, "Show platform").click();
      await expect(panel).toContainText("Platform 6 · Central Station");
    }
    await button(panel, "Close Coastal Express").click();
    await expect(panel).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await button(controls, "Embedded").click();
  await expect(morning).toContainText("Platform 6 · Central Station");
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveCount(2);
});

test("high contrast keeps both chats accessible and a keyboard approval returns to the composer", async ({ page }) => {
  await page.goto("/v1-preview");
  const morning = page.getByRole("region", { name: "Coastal Express", exact: true });
  await request(morning, 2);
  await expect(button(morning, "Approve")).toBeVisible();
  const contrast = page.getByRole("button", { name: "High contrast" });
  await contrast.click();
  await expect(contrast).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-omnichat-root][data-theme="high-contrast"]')).toHaveCount(2);
  expect((await new AxeBuilder({ page }).analyze()).violations.map(issue => issue.id)).toEqual([]);
  await button(morning, "Approve").press("Enter");
  await expect(morning).toContainText("Reserved 2 seats on the 08:40 Coastal Express.");
  await expect(morning.getByRole("textbox", { name: "Message", exact: true })).toBeFocused();
  await expect(morning.locator('[data-slot="oc-chat-status"]')).toHaveText("Reply finished");
  for (const name of ["Floating", "Drawer", "Sheet", "Inline drawer", "Inline sheet"]) {
    await button(page.getByRole("group", { name: "Chat layout" }), name).click();
    await expect(morning.getByText("08:40", { exact: true })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations.map(issue => issue.id), name).toEqual([]);
  }
});
