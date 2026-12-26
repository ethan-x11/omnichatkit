import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const generated = readFileSync("temp/preview-project/frontend-modules-test/app/v1-docs/examples/index.ts", "utf8");
const names = [...generated.matchAll(/^ {2}"([\w-]+)":/gmu)].map(match => match[1] ?? "");

const example = (page: Page) => page.getByTestId("example");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function open(page: Page, name: string) {
  await page.goto("/v1-docs/" + name);
  await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
}

async function ask(page: Page, name: string, text: string) {
  await open(page, name);
  await send(page, text);
}

async function send(page: Page, text: string) {
  await page.getByLabel("Message", { exact: true }).fill(text);
  // Stop takes the place of Send until the previous reply ends.
  await button(page, "Send").click();
}

async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).analyze()).violations.map(issue => issue.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

test.describe.configure({ mode: "parallel" });

// Loading each page is most of the cost, so a few tests share the list and run in parallel.
const groups = 7;
for (let group = 0; group < groups; group++) {
  test(`documentation examples render without errors, ${String(group + 1)} of ${String(groups)}`, async ({ page }) => {
    expect(names.length).toBeGreaterThan(90);
    const problems: string[] = [];
    let current = "";
    page.on("pageerror", error => problems.push(`${current}: ${error.message}`));
    page.on("console", message => { if (message.type() === "error") problems.push(`${current}: ${message.text()}`); });
    for (const name of names.filter((_name, index) => index % groups === group)) {
      current = name;
      await open(page, name);
      await expect(example(page).locator("*").first(), name).toBeVisible();
      await expect(example(page), name).not.toContainText("rejected");
      await expect(example(page).locator('[data-slot="oc-surface-loading"], [data-slot="oc-surface-error"]'), name).toHaveCount(0);
      await accessible(page);
    }
    expect(problems).toEqual([]);
  });
}

test("the quickstart chat answers and confirms an A2UI action", async ({ page }) => {
  await ask(page, "QuickstartChat", "When is the next one?");
  await expect(example(page)).toContainText("The next train leaves from platform 6.");
  await send(page, "Show my boarding details");
  await button(page, "Confirm seat").click();
  await expect(example(page).getByRole("heading", { name: "Seat confirmed" })).toBeVisible();
  await accessible(page);
});

test("saved titles hide card numbers while the open chat keeps them", async ({ page }) => {
  await ask(page, "MaskedChat", "Pay with 4111 1111 1111 1111");
  await expect(example(page).getByRole("article", { name: "You" })).toContainText("4111 1111 1111 1111");
  await expect(example(page)).toContainText("The next train leaves from platform 6.");
  const saved = example(page).locator('[data-slot="oc-session-title"]');
  if (!await saved.isVisible()) await button(page, "Sessions").click();
  await expect(page.locator('[data-slot="oc-session-title"]')).toHaveText("Pay with [card number]");
  await accessible(page);
});

test("the URL policy opens listed hosts and blocks others", async ({ page, context }) => {
  await context.route(/^https:\/\/(?:example\.com|other\.test)\//, route => route.fulfill({ body: "Timetable" }));
  await ask(page, "TrustedLinksChat", "Show me the links");
  await button(page, "Other site").click();
  await expect(example(page).getByRole("alert")).toContainText("Action failed. Try again.");
  expect(context.pages()).toHaveLength(1);
  const popup = context.waitForEvent("page");
  await button(page, "Timetable").click();
  expect((await popup).url()).toBe("https://example.com/timetable");
  await accessible(page);
});

test("a named tool result and a custom catalog render their surfaces", async ({ page }) => {
  await ask(page, "TrainChat", "Find a train");
  await expect(example(page).getByText("Platform 6", { exact: true })).toBeVisible();
  await ask(page, "SeatChat", "Which seats are free?");
  await button(page, "12B").click();
  await expect(example(page).getByRole("heading", { name: "Seat 12B selected" })).toBeVisible();
  await accessible(page);
});

test("a browser tool waits for approval and returns its result to the agent", async ({ page }) => {
  await ask(page, "BookingChat", "Reserve two seats");
  await expect(example(page).getByRole("group", { name: /Reserve seats/ })).toBeVisible();
  await accessible(page);
  await button(page, "Approve").click();
  await expect(example(page)).toContainText("Your seats are reserved.");
  await expect(button(page, "Approve")).toHaveCount(0);
});

test("layouts, a docked surface and a custom tool view follow the guide", async ({ page }) => {
  await open(page, "FloatingChat");
  await button(page, "Open Travel guide").click();
  await send(page, "When is the next one?");
  await expect(page.getByRole("dialog", { name: "Travel guide" })).toContainText("platform 6");
  await open(page, "ItineraryWithChat");
  await button(page, "Ask about this trip").click();
  await expect(page.getByRole("dialog", { name: "Travel guide" })).toBeVisible();
  await ask(page, "DockedSurfaceChat", "Show my boarding details");
  await expect(example(page)).toContainText("Here are your boarding details.");
  const canvas = page.getByRole("tab", { name: "Canvas" });
  // The surface arrives after the text. A narrow layout then puts it in a tab.
  await expect(canvas.or(button(page, "Confirm seat")).first()).toBeVisible();
  if (await canvas.isVisible()) await canvas.click();
  await expect(button(page, "Confirm seat")).toBeVisible();
  await ask(page, "ChatWithToolRenderer", "Find a train");
  await expect(example(page).getByText("Found trains to Kyoto")).toBeVisible();
  await ask(page, "Chat", "Find a train");
  await expect(example(page).getByText("Complete", { exact: true })).toBeVisible();
});

test("models load from the documented endpoint and reach the agent", async ({ page }) => {
  await open(page, "ChatWithModels");
  await button(page, "Select model").click();
  await page.getByRole("option", { name: /guide-large/ }).or(page.getByRole("button", { name: /guide-large/ })).first().click();
  await page.keyboard.press("Escape");
  await send(page, "When is the next one?");
  await expect(example(page)).toContainText("Answered by guide-large.");
});

test("API sessions survive a reload", async ({ page }, { project }) => {
  const title = `Saved on ${project.name} ${String(Date.now())}`;
  await ask(page, "SavedChat", title);
  await expect(example(page)).toContainText("from platform 6.");
  const saved = page.waitForResponse(response => response.url().includes("/messages") && response.ok());
  await send(page, "And the one after?");
  await saved;
  await page.reload();
  const row = page.locator('[data-slot="oc-session-row"]').filter({ hasText: title });
  // The session list is closed on a narrow page.
  await expect(button(page, "New chat").or(button(page, "Sessions")).first()).toBeVisible();
  if (!await button(page, "New chat").isVisible()) await button(page, "Sessions").click();
  await row.getByRole("button", { name: title, exact: true }).first().click();
  await expect(example(page)).toContainText("And the one after?");
});

test("the headless example streams its own reply", async ({ page }) => {
  await open(page, "HeadlessChat");
  await button(page, "Next train?").click();
  await expect(example(page).getByRole("status")).toContainText("platform 6");
});

test("an A2UI form checks input and sends the documented action", async ({ page }) => {
  await open(page, "guide-form");
  await expect(button(page, "Save passenger")).toBeDisabled();
  await page.getByLabel("Name").fill("Rosa");
  await expect(example(page)).toContainText("Passenger: Rosa");
  await button(page, "Save passenger").click();
  await expect(example(page)).toContainText('Sent savePassenger {"name":"Rosa"}');
});
