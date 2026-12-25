import { expect, test } from "@playwright/test";
import pkg from "../../package.json" with { type: "json" };

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the server renders the universal imports", async ({ page }) => {
    const response = await page.goto("/v1-smoke");
    expect(response?.status()).toBe(200);
    await expect(page.getByText("v" + pkg.version, { exact: true })).toBeVisible();
    const server = page.getByRole("region", { name: "Server component" });
    await expect(server.locator("code")).toHaveText([
      "omnichatkit/core", "omnichatkit/a2ui", "omnichatkit/server",
      "omnichatkit/adapters/ag-ui", "omnichatkit/adapters/a2a", "omnichatkit/adapters/mcp", "omnichatkit/adapters/classic",
    ]);
    await expect(page.getByRole("button", { name: "Test interaction" })).toBeDisabled();
    const client = page.getByRole("region", { name: "Client component" });
    await expect(client.getByRole("status")).toHaveText("Waiting for JavaScript");
  });
});

test("the client imports hydrate and the package stylesheet loads", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  const response = await page.goto("/v1-smoke");
  expect(response?.status()).toBe(200);
  const client = page.getByRole("region", { name: "Client component" });
  await expect(client.locator("code")).toHaveText([
    "omnichatkit", "omnichatkit/ui", "omnichatkit/motion", "omnichatkit/styles.css",
  ]);
  expect(await page.evaluate(() => Array.from(document.styleSheets).some(sheet =>
    Array.from(sheet.cssRules).some(rule => /^@layer omnichat\b/.test(rule.cssText)),
  ))).toBe(true);
  const button = page.getByRole("button", { name: "Test interaction" });
  await expect(button).toBeEnabled();
  await expect(client.getByRole("status")).toHaveText("Ready to test");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(client.getByRole("status")).toHaveText("1 interaction confirmed");
  await button.click();
  await expect(client.getByRole("status")).toHaveText("2 interactions confirmed");
  const first = page.getByRole("group", { name: "Store A" });
  const second = page.getByRole("group", { name: "Store B" });
  await first.getByRole("button", { name: "Add session" }).click();
  await expect(first).toContainText("1 session");
  await expect(second).toContainText("0 sessions");
  await second.getByRole("button", { name: "Add session" }).click();
  await second.getByRole("button", { name: "Add session" }).click();
  await expect(first).toContainText("1 session");
  await expect(second).toContainText("2 sessions");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Package explorer" }).click();
  await expect(page.getByRole("heading", { name: "Package explorer" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("switching prompts restores the previously selected reply", async ({ page }) => {
  await page.goto("/v1-smoke");
  const prompt = page.getByRole("group", { name: "Prompt" });
  const reply = page.getByRole("group", { name: "Reply" });
  const input = prompt.getByRole("textbox");
  const regenerate = reply.getByRole("button", { name: "Regenerate" });
  await expect(reply.getByRole("button", { name: "Previous Reply" })).toBeDisabled();
  await regenerate.click();
  await regenerate.click();
  await expect(reply.getByRole("button", { name: "Next Reply" })).toBeDisabled();
  await reply.getByRole("button", { name: "Previous Reply" }).click();
  await expect(reply).toContainText("2 / 3");
  await expect(reply).toContainText("Chapter & Cup");
  await input.fill("Name a library café.");
  await input.press("Enter");
  await expect(prompt).toContainText("2 / 2");
  await expect(reply).toContainText("1 / 1");
  await regenerate.click();
  await prompt.getByRole("button", { name: "Previous Prompt" }).click();
  await expect(input).toHaveValue("Name a bookshop café.");
  await expect(reply).toContainText("2 / 3");
  await expect(reply).toContainText("Chapter & Cup");
  await prompt.getByRole("button", { name: "Next Prompt" }).click();
  await expect(input).toHaveValue("Name a library café.");
  await expect(reply).toContainText("2 / 2");
  await expect(reply).toContainText("Paperbacks and Pour-Overs");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the cache reloads evicted messages and retains the most recently viewed sessions", async ({ page }) => {
  await page.goto("/v1-smoke");
  const cache = page.getByRole("region", { name: "Session cache" });
  const books = cache.getByRole("button", { name: /Books/ });
  const travel = cache.getByRole("button", { name: /Travel/ });
  const music = cache.getByRole("button", { name: /Music/ });
  await expect(books).toContainText("Reload");
  await travel.click();
  await expect(cache).toContainText("Cache hit");
  await books.focus();
  await page.keyboard.press("Enter");
  await expect(books).toHaveAttribute("aria-pressed", "true");
  await expect(cache).toContainText("Recommend a short mystery novel.");
  await expect(cache).toContainText("Reloaded from sample data");
  await expect(travel).toContainText("Cached");
  await expect(music).toContainText("Reload");
  await music.click();
  await expect(cache).toContainText("Make a playlist for a rainy day.");
  await expect(cache).toContainText("5 / 6 cached");
  await expect(cache.getByRole("button", { name: /Cached/ })).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the stream sample batches text and resets timing on replay", async ({ page }) => {
  await page.goto("/v1-smoke");
  const stream = page.getByRole("region", { name: "Stream batching" });
  const stats = stream.locator("dd");
  await expect(stats).toHaveText(["0", "0", "—", "—"]);
  for (const name of ["Run sample", "Replay sample"]) {
    await stream.getByRole("button", { name }).click();
    await expect(stream.getByRole("button", { name: "Streaming…" })).toBeDisabled();
    await expect(stream.getByRole("button", { name: "Replay sample" })).toBeEnabled();
    await expect(stream).toContainText(
      "The morning train leaves at nine from platform four. Sit on the left for a view of the lake at sunrise.",
    );
    await expect(stats).toHaveText(["21", "7", /^\d+\.\d ms$/, /^\d+\.\d$/]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("inline tags and provider events render separate timed notes and the same reply", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Reasoning extraction" });
  const reply = demo.locator('[aria-live="polite"]');
  const summary = demo.locator("summary");
  const notes = demo.getByText("Departure at 09:00. Journey time of 45 minutes.");
  for (const name of ["Run inline tags", "Run provider events"]) {
    await demo.getByRole("button", { name }).click();
    await expect(summary).toHaveText("Thinking…");
    await expect(reply).toHaveText("Waiting for the reply.");
    await expect(summary).toHaveText(/^Thought for \d+\.\ds$/);
    await expect(reply).toHaveText("The train arrives at 09:45.");
    await expect(notes).toBeHidden();
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(notes).toBeVisible();
    await summary.click();
    await expect(notes).toBeHidden();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("tool calls show partial input and gate execution and terminal actions", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Tool call" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  for (const [action, status, result] of [
    ["Deny", "denied", "Permission denied."],
    ["Cancel", "cancelled", "Lookup cancelled."],
    ["Simulate error", "output-error", "Timetable unavailable."],
    ["Return result", "output-available", '{"departure":"09:00","platform":4}'],
  ] as const) {
    await expect(demo).toContainText("input-streaming");
    await expect(demo.getByText('{"station":"Ky', { exact: true })).toBeVisible();
    await button("Finish input").click();
    await expect(demo).toContainText("input-available");
    await expect(demo).toContainText('{"station":"Kyoto","line":"Local"}');
    await button("Request approval").click();
    await expect(demo).toContainText("awaiting-approval");
    await expect(button("Return result")).toHaveCount(0);
    if (action === "Simulate error" || action === "Return result") {
      await button("Approve").press("Enter");
      await expect(demo).toContainText("executing");
    }
    await button(action).click();
    await expect(demo).toContainText(status);
    await expect(demo).toContainText(result);
    await expect(demo.getByRole("button")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await button("Reset sample").click();
  }
});

test("stream recovery preserves text and the completed tool across retries, stop and manual resume", async ({ page }) => {
  await page.clock.install();
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Stream recovery" });
  const button = (name: string) => demo.getByRole("button", { name });
  const partial = "Your train departs at 09:00.";
  const full = partial + " It arrives at 09:45.";
  await expect(button("Drop once")).toBeEnabled();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await button("Keep dropping").click();
  await expect(demo).toContainText("reconnecting");
  await expect(demo).toContainText(partial);
  await button("Stop stream").click();
  await page.clock.runFor(1000);
  await expect(demo).toContainText("Connection attempts · 1");
  await expect(demo).toContainText("idle");
  await button("Reset sample").click();
  await button("Drop once").click();
  await page.clock.runFor(700);
  await expect(demo).toContainText(full);
  await expect(demo).toContainText("Connection attempts · 2");
  await button("Reset sample").click();
  await button("Keep dropping").click();
  await page.clock.runFor(4500);
  await expect(demo).toContainText("Automatic retries exhausted.");
  await expect(demo).toContainText("Connection attempts · 4");
  await expect(demo).toContainText("Platform 4");
  await expect(demo.getByText(partial, { exact: true })).toBeVisible();
  await button("Retry").click();
  await expect(demo.getByText(full, { exact: true })).toBeVisible();
  await expect(demo).toContainText("Platform 4");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("A2A sends the renderer model only for an opted-in surface", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "A2A transport" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  for (const sync of [false, true]) {
    await button(sync ? "Sync on" : "Sync off").click();
    const turn = page.waitForRequest(req => req.url().endsWith("/v1-smoke/a2a"));
    await button("Load pass").click();
    expect((await turn).headers()["x-a2a-extensions"]).toBe("https://a2ui.org/a2a-extension/a2ui/v1.0");
    await expect(demo).toContainText("Kyoto day pass");
    const action = page.waitForRequest(req => req.url().endsWith("/v1-smoke/a2a"));
    await button("Check fare").click();
    const payload: unknown = (await action).postDataJSON();
    expect(payload).toMatchObject({ method: "SendMessage", params: { message: { parts: [{
      metadata: { mimeType: "application/a2ui+json" }, data: [{ version: "1.0", action: { name: "fare" } }],
    }] } } });
    expect(JSON.stringify(payload).includes("a2uiRendererDataModel")).toBe(sync);
    await expect(demo).toContainText(sync ? "2 passengers · ¥2,200" : "Passenger count stayed local");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("session drafts save on first prompt and export the same transcript in both formats", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Session lifecycle" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  const prompt = demo.getByRole("textbox", { name: "Session prompt" });
  const preview = demo.locator("pre");
  await expect(demo).toContainText("UNINITIALIZED");
  await button("New draft").click();
  await expect(demo).toContainText("DRAFT");
  await expect(demo).toContainText("Sessions created · 0");
  await expect(button("Send prompt")).toBeDisabled();
  await prompt.fill("Plan   a trip <now>");
  await prompt.press("Enter");
  await expect(demo).toContainText("ACTIVE_SYNCED");
  await expect(preview).toContainText("# Plan a trip &lt;now&gt;");
  await prompt.fill("By train");
  await button("Send prompt").click();
  await expect(demo).toContainText("Sessions created · 1 Messages · 2");
  await button("Show JSON").click();
  await expect(preview).toContainText('"sessionId": "memory_1"');
  await button("Archive").click();
  await expect(demo).toContainText("ARCHIVED");
  await expect(button("Pin")).toBeDisabled();
  await expect(prompt).toHaveCount(0);
  await button("Restore").click();
  await button("Show Markdown").click();
  await expect(preview).toContainText("By train");
  await expect(prompt).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("local adapters page and restore memory sessions and isolate disabled threads", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Session lifecycle" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  const history = demo.getByRole("group", { name: "Session history" });
  const search = history.getByRole("searchbox");
  const preview = demo.locator("pre");
  async function start(title: string) {
    await button("New draft").click();
    await demo.getByRole("textbox", { name: "Session prompt" }).fill(title);
    await button("Send prompt").click();
    await expect(preview).toContainText(title);
  }
  await start("Kyoto trains");
  await button("Pin").click();
  await start("Osaka hotels");
  await start("Tokyo food");
  await expect(history.getByRole("button", { name: "Kyoto trains" })).toBeVisible();
  await expect(button("Osaka hotels")).toHaveCount(0);
  await button("Next page").click();
  await button("Osaka hotels").click();
  await expect(preview).toContainText("Osaka hotels");
  await search.fill("KYOTO");
  await button("Kyoto trains").click();
  await expect(preview).toContainText("Kyoto trains");
  await button("Archive").click();
  await expect(history).toContainText("No matching sessions");
  await button("Archived").click();
  await expect(button("Kyoto trains")).toBeVisible();
  await button("Disabled").click();
  await expect(history).toHaveCount(0);
  await start("Temporary note");
  await start("Separate note");
  await expect(preview).not.toContainText("Temporary note");
  await expect(demo).toContainText("Messages · 1");
  await button("Memory").click();
  await expect(history).toBeVisible();
  await expect(demo).not.toContainText("Separate note");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("HTTP conflict recovery reloads the server or saves the rejected edit in a separate session", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Session conflict" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  for (const action of ["Reload", "Fork"]) {
    const rejected = page.waitForResponse(response =>
      response.url().endsWith("/v1-smoke/sessions/trip") && response.request().method() === "PATCH");
    await button("Simulate conflict").click();
    const response = await rejected;
    expect(response.status()).toBe(412);
    expect(response.request().headers()["if-match"]).toBe('"2"');
    await expect(demo).toContainText("CONFLICT_PAUSED");
    await expect(demo.getByRole("alert")).toContainText("Kyoto by night");
    await button(action).click();
    await expect(demo).toContainText("ACTIVE_SYNCED");
    await expect(demo.getByRole("alert")).toHaveCount(0);
    await expect(demo).toContainText(action === "Fork" ? "Kyoto by night" : "Kyoto in spring");
    await expect(demo).toContainText(action === "Fork" ? "Session · copy" : "Session · trip");
    await expect(demo).toContainText("Messages · 1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});

test("Classic confirms immediate switches, queues the next turn and maps the legacy reply", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "Classic transport" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  for (const immediate of [true, false]) {
    await button("Stream sample").click();
    await expect(demo).toContainText("Kyoto Express");
    if (immediate) {
      await button("Switch now").click();
      await expect(demo).toContainText("Stop this reply");
      await button("Confirm switch").click();
      await expect(demo).toContainText("Reply stopped");
    } else {
      await button("Next turn").click();
      await expect(demo).toContainText("Switch queued");
      await expect(demo).toContainText("departs at 09:00");
    }
    await expect(demo).toContainText("Quick → Guide");
    await expect(demo).toContainText("Tools enabled");
    await expect(demo).toContainText("Kyoto Express");
    const response = page.waitForResponse(res => res.url().endsWith("/v1-smoke/classic"));
    await button("Check platform").click();
    expect((await response).request().postDataJSON()).toMatchObject({ model: "guide", query: "Which platform?" });
    await expect(demo).toContainText("Platform 4");
    await button("Reset sample").click();
  }
});

test("MCP resolves standard and legacy layouts and sends a seat action", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "MCP transport" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  for (const legacy of [false, true]) {
    await button(legacy ? "Legacy link" : "Standard link").click();
    const read = page.waitForRequest(req => req.url().endsWith("/v1-smoke/mcp") &&
      req.headers()["mcp-method"] === "resources/read");
    await button("Load layout").click();
    expect((await read).postDataJSON()).toMatchObject({ params: { uri: legacy ? "a2ui://legacy-seats" : "a2ui://seats" } });
    await expect(demo).toContainText("Window and aisle available");
    const call = page.waitForRequest(req => req.url().endsWith("/v1-smoke/mcp") &&
      req.headers()["mcp-name"] === "a2ui_action");
    await button("Choose window").click();
    expect((await call).postDataJSON()).toMatchObject({ params: {
      name: "a2ui_action", arguments: { surfaceId: "seats", name: "window" },
    } });
    await expect(demo).toContainText("Window seat 12A");
    await button("Reset seats").click();
    await expect(demo).toContainText("Ready");
  }
});

test("AG-UI streams live events, stops cleanly and sends a separate A2UI action", async ({ page }) => {
  await page.goto("/v1-smoke");
  const demo = page.getByRole("region", { name: "AG-UI transport" });
  const button = (name: string) => demo.getByRole("button", { name, exact: true });
  await button("Start sample").click();
  await expect(demo).toContainText("Your train");
  await button("Stop sample").click();
  await expect(demo).toContainText("Stopped");
  await expect(button("Show platform")).toHaveCount(0);
  await button("Start sample").click();
  await expect(demo).toContainText("Your train to Kyoto leaves at 09:00.");
  await expect(demo).toContainText("lookupTrain");
  await expect(demo).toContainText("1 state update");
  await expect(demo).toContainText("Complete");
  const response = page.waitForResponse(res => res.url().endsWith("/v1-smoke/ag-ui"));
  await button("Show platform").click();
  expect((await response).request().postDataJSON()).toMatchObject({
    envelope: { version: "1.0", action: { name: "platform", surfaceId: "trip" } },
    metadata: { threadId: "train" },
  });
  await expect(demo).toContainText("Platform 4");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
