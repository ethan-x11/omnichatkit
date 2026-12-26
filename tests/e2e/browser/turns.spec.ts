import { composer, expect, protocols, replies, send, test } from "./harness";

for (const protocol of protocols) {
  test(`${protocol} streams a reply and a generated card through the server proxy`, async ({ page, backend }) => {
    await backend.open({ protocol });
    await send(page, "Trains");
    const reply = replies(page).last();
    // MCP returns a whole tool result. The other protocols must show text while the agent is still working.
    if (protocol === "mcp") await expect(page.getByRole("status", { name: "Assistant is typing" })).toBeVisible();
    else await expect(reply).toContainText("Looking up trains.");
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    await expect(page.getByText("Platform 4")).toHaveCount(0);
    await backend.release();
    // AG-UI and Classic agents emit a Platform macro, which only the proxy can expand.
    await expect(reply.getByText("Platform 4")).toBeVisible();
    await expect(reply).toContainText("Found one.");
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test(`${protocol} stops the agent when the user presses Stop`, async ({ page, backend }) => {
    await backend.open({ protocol });
    await send(page, "Trains");
    await expect.poll(async () => (await backend.log(protocol)).length).toBeGreaterThan(protocol === "mcp" ? 1 : 0);
    if (protocol !== "mcp") await expect(replies(page).last()).toContainText("Looking up trains.");
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    if (protocol !== "mcp") {
      await expect.poll(async () => (await backend.log("stream")).map(entry => entry.closed)).toEqual([true]);
      await expect(replies(page).last()).toContainText("Looking up trains.");
    }
    // The chat stays usable, and nothing from the abandoned turn arrives later.
    await backend.release();
    await send(page, "Kyoto");
    await expect(replies(page).last()).toContainText("You said Kyoto.");
    await expect(page.getByText("Platform 4")).toHaveCount(0);
  });
}

test("a JSON result from an AG-UI server tool is a table that scrolls inside its card on a phone", async ({ page, backend }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await backend.open();
  await send(page, "Timetable");
  const reply = replies(page).last();
  await expect(reply).toContainText("Two trains leave soon.");
  await reply.getByRole("button", { name: /^Find departures/ }).click();
  const table = reply.getByRole("group", { name: "Table results" });
  await expect(table.getByRole("columnheader")).toHaveText(["train", "departure", "arrival", "platform", "destination", "operator"]);
  await expect(table.getByRole("row").nth(1).getByRole("cell")).toHaveText(
    ["Hikari 503", "08:10", "10:30", "11", "Shin-Osaka", "JR Central"]);
  expect(await table.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

for (const protocol of ["ag-ui", "a2a", "classic"]) {
  test(`${protocol} keeps the partial reply and reports a connection dropped mid-turn`, async ({ page, backend }) => {
    await backend.open({ protocol });
    await send(page, "Drop");
    await expect(replies(page).last()).toContainText("Checking the timetable");
    await backend.release();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(replies(page).last()).toContainText("Checking the timetable");
    await expect(composer(page)).toBeEditable();
    await send(page, "Kyoto");
    await expect(replies(page).last()).toContainText("You said Kyoto.");
  });
}

test("A2A and MCP identify their protocol to the agent through the proxy", async ({ page, backend }) => {
  await backend.open({ protocol: "a2a" });
  await send(page, "Kyoto");
  await expect(replies(page).last()).toContainText("You said Kyoto.");
  const [turn] = await backend.log("a2a");
  expect(turn?.headers).toMatchObject({ "a2a-version": "1.0", "x-a2a-extensions": "https://a2ui.org/a2a-extension/a2ui/v1.0" });
  expect(turn?.body).toMatchObject({ method: "SendStreamingMessage", params: { message: {
    role: "ROLE_USER", parts: [{ text: "Kyoto" }],
    metadata: { a2uiRendererCapabilities: { "1.0": { supportedCatalogIds: [expect.stringContaining("/basic/")] } } },
  } } });
  await backend.open({ protocol: "mcp" });
  await send(page, "Trains");
  await backend.release();
  await expect(page.getByText("Platform 4")).toBeVisible();
  const calls = (await backend.log("mcp")).filter(entry => !(entry.body?.params as { name?: string }).name?.startsWith("a2ui_"));
  expect(calls.map(entry => entry.headers?.["mcp-method"])).toEqual(expect.arrayContaining(["tools/list", "tools/call", "resources/read"]));
  expect(calls.find(entry => entry.body?.method === "resources/read")?.headers?.["mcp-name"]).toBe("a2ui://rail/board");
});
