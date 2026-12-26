import type { Page } from "@playwright/test";
import { composer, expect, protocols, replies, send, test } from "./harness";

const row = (page: Page, title: string) =>
  page.getByRole("group", { name: "Session list" }).getByRole("button", { name: title, exact: true });

async function rename(page: Page, from: string, to: string) {
  await row(page, from).press("F2");
  await page.getByRole("textbox", { name: "Session title" }).fill(to);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

const conflict = "This session changed elsewhere.";

test("a stale rename offers Reload, which keeps the other device's version", async ({ page, backend }) => {
  await backend.open({ sessions: "" });
  await send(page, "Kyoto");
  await expect(replies(page).last()).toContainText("You said Kyoto.");
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
  await backend.rename("session-1", "Kyoto by night train");
  await rename(page, "Kyoto", "Kyoto in spring");
  await expect(page.getByRole("alert")).toContainText(conflict);
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(row(page, "Kyoto by night train")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(replies(page).last()).toContainText("You said Kyoto.");
  expect((await backend.sessions()).map(thread => thread.session.title)).toEqual(["Kyoto by night train"]);
  // The reloaded version is current, so the same edit now succeeds.
  await rename(page, "Kyoto by night train", "Kyoto in spring");
  await expect.poll(async () => (await backend.sessions())[0]?.session.title).toBe("Kyoto in spring");
});

test("a stale rename offers Fork, which keeps both versions and the transcript", async ({ page, backend }) => {
  await backend.open({ sessions: "" });
  await send(page, "Kyoto");
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
  await backend.rename("session-1", "Kyoto by night train");
  await rename(page, "Kyoto", "Kyoto in spring");
  await page.getByRole("button", { name: "Fork" }).click();
  await expect(row(page, "Kyoto in spring")).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(replies(page).last()).toContainText("You said Kyoto.");
  const threads = await backend.sessions();
  expect(threads.map(thread => thread.session.title)).toEqual(["Kyoto by night train", "Kyoto in spring"]);
  expect(threads[1]?.messages.map(message => message.role)).toEqual(["user", "assistant"]);
  // The chat continues in the fork.
  await send(page, "Nara");
  await expect.poll(async () => (await backend.sessions()).map(thread => thread.messages.length)).toEqual([2, 4]);
});

test("a reply saved after another device changed the session is not lost", async ({ page, backend }) => {
  await backend.open({ sessions: "" });
  await send(page, "Kyoto");
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
  await backend.rename("session-1", "Kyoto by night train");
  await send(page, "Nara");
  await expect(replies(page).last()).toContainText("You said Nara.");
  await expect(page.getByRole("alert")).toContainText("Could not save this conversation.");
  // A later reply without this one would leave a gap in the saved thread, so sending waits for the retry.
  await composer(page).fill("Osaka");
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(4);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeEnabled();
  const [thread] = await backend.sessions();
  expect(thread?.session.title).toBe("Kyoto by night train");
  // Every message still hangs off the one before it.
  expect(thread?.messages.map(message => message.parentId)).toEqual([null, ...thread?.messages.slice(0, 3).map(message => message.id) ?? []]);
});

for (const protocol of protocols) {
  test(`${protocol} names a new chat after the first reply`, async ({ page, backend }) => {
    await backend.open({ protocol, sessions: "", titles: "" });
    await send(page, "Kyoto");
    await expect(row(page, "Autumn by train")).toBeVisible();
    await expect(replies(page)).toHaveCount(1);
    // The new title changed the session's version. The next reply must still save.
    await send(page, "Nara");
    await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(4);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect((await backend.sessions()).map(thread => thread.session.title)).toEqual(["Autumn by train"]);
    const requests = (await backend.log(protocol)).map(entry => JSON.stringify(entry.body));
    expect(requests.filter(body => body.includes("Write a title"))).toHaveLength(1);
  });
}

test("a starter prompt opens one saved chat that keeps its later turns", async ({ page, backend }) => {
  await backend.open({ sessions: "", titles: "", suggestions: "" });
  await page.getByRole("button", { name: "Plan a trip" }).dblclick();
  await expect(replies(page)).toContainText(["You said Autumn in Nara."]);
  await expect(row(page, "Autumn by train")).toBeVisible();
  await expect(page.getByRole("group", { name: "Suggestions" })).toHaveCount(0);
  await send(page, "Osaka");
  await expect.poll(async () => (await backend.sessions()).map(thread => thread.messages.length)).toEqual([4]);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect((await backend.log("sessions")).filter(entry => entry.method === "POST" && !entry.path?.includes("messages"))).toHaveLength(1);
});

test("a rename on another device wins over a title that arrives later", async ({ page, backend }) => {
  await backend.open({ sessions: "", titles: "" });
  await send(page, "Osaka");
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
  await backend.rename("session-1", "Osaka food tour");
  await backend.release();
  await expect.poll(async () => (await backend.log("sessions")).filter(entry => entry.method === "PATCH").length).toBe(1);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect((await backend.sessions()).map(thread => thread.session.title)).toEqual(["Osaka food tour"]);
});

test("a saved chat reopens from the sessions API after a page reload", async ({ page, backend }) => {
  await backend.open({ sessions: "" });
  await send(page, "Kyoto");
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
  await page.reload();
  await row(page, "Kyoto").click();
  await expect(replies(page).last()).toContainText("You said Kyoto.");
});

for (const parts of [false, true]) {
  test(`a form, its button's result and a tool card return after a page reload in ${parts ? "separate parts" : "OmniChat"}`, async ({ page, backend }) => {
    await backend.open({ sessions: "", surfaces: "", ...(parts && { parts: "" }) });
    await send(page, "Timetable");
    await expect(replies(page).last()).toContainText("Two trains leave soon.");
    await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
    await send(page, "Booking");
    await page.getByRole("textbox", { name: "Passenger" }).fill("Ana");
    await page.getByRole("textbox", { name: "Card PIN" }).fill("4711");
    await page.getByRole("button", { name: "Hold seats" }).click();
    await expect(page.getByText("Doors open on the left")).toBeVisible();
    await expect.poll(async () => (await backend.sessions())[0]?.surfaces?.[0]?.dataModel).toEqual({ seats: 2, name: "Ana", pin: "" });
    await expect.poll(async () => JSON.stringify((await backend.sessions())[0]?.surfaces)).toContain("Doors open on the left");

    await page.reload();
    await row(page, "Timetable").click();
    await expect(page.getByRole("textbox", { name: "Passenger" })).toHaveValue("Ana");
    await expect(page.getByRole("textbox", { name: "Card PIN" })).toHaveValue("");
    await expect(page.getByText("Held 2 seats")).toBeVisible();
    await expect(page.getByText("Doors open on the left")).toBeVisible();
    // The restored form still asks the agent for its price.
    await expect(page.getByText("Fare ¥9,000")).toBeVisible();
    await replies(page).first().getByRole("button", { name: /^Find departures/ }).click();
    await expect(replies(page).first().getByRole("cell", { name: "Hikari 503" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);

    // Only the version of a chat protects its messages. Saving a form must not change it.
    await page.getByRole("textbox", { name: "Passenger" }).fill("Ben");
    await expect.poll(async () => (await backend.sessions())[0]?.surfaces?.[0]?.dataModel.name).toBe("Ben");
    await send(page, "Nara");
    await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(6);
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(JSON.stringify(await backend.log("sessions"))).not.toContain("4711");
    expect(await page.evaluate(() => (window as { chatErrors?: string[] }).chatErrors)).toBeUndefined();
  });
}

test("text typed just before the page closes is saved", async ({ page, backend }) => {
  await backend.open({ sessions: "", surfaces: "" });
  await send(page, "Booking");
  await expect.poll(async () => (await backend.sessions())[0]?.surfaces?.length).toBe(1);
  await page.getByRole("textbox", { name: "Passenger" }).fill("Ana");
  await page.reload();
  await expect.poll(async () => (await backend.sessions())[0]?.surfaces?.[0]?.dataModel.name).toBe("Ana");
});

test("a server without the surfaces route never hears about them", async ({ page, backend }) => {
  await backend.open({ sessions: "" });
  await send(page, "Booking");
  await page.getByRole("textbox", { name: "Passenger" }).fill("Ana");
  await expect.poll(async () => (await backend.sessions())[0]?.messages.length).toBe(2);
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForTimeout(1500);
  expect((await backend.log("sessions")).filter(entry => entry.path?.includes("surfaces"))).toEqual([]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("separate parts save, name and reopen a chat, and show each card once", async ({ page, backend }) => {
  await backend.open({ parts: "", sessions: "", titles: "" });
  await send(page, "Kyoto");
  await expect(row(page, "Autumn by train")).toBeVisible();
  await send(page, "Trains");
  await backend.release();
  const cards = page.getByRole("complementary", { name: "Cards" });
  await expect(cards.getByText("Platform 4")).toBeVisible();
  await expect(page.getByText("Platform 4")).toHaveCount(1);
  await expect.poll(async () => (await backend.sessions()).map(thread => thread.messages.length)).toEqual([4]);
  // Two replies, each appended once with its question.
  const appends = (await backend.log("sessions")).filter(entry => entry.method === "POST" && entry.path?.includes("messages"));
  expect(appends).toHaveLength(2);

  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await expect(replies(page)).toHaveCount(0);
  await expect(cards.getByText("Platform 4")).toHaveCount(0);
  await page.reload();
  await row(page, "Autumn by train").click();
  await expect(replies(page)).toHaveCount(2);
  await expect(replies(page).first()).toContainText("You said Kyoto.");
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Search sessions" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
