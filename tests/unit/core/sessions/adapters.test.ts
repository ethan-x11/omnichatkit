import { expect, test, vi } from "vitest";
import {
  createDisabledSessionAdapter, createMemorySessionAdapter, createSessionController,
  type CanonicalMessage, type SessionCreateInput,
} from "../../../../src/core";

function input(title: string, time = 10): SessionCreateInput {
  return {
    title, createdAtMs: time, updatedAtMs: time, pinned: false, archived: false,
    tags: ["Travel"], modelId: "local", modelParameters: { temperature: 0.5 },
  };
}

function message(sessionId: string, id = "m"): CanonicalMessage {
  return {
    id, sessionId, parentId: null, role: "user", createdAtMs: 20,
    parts: [{ id: "t", type: "text", text: "Hello", isStreaming: false }],
  };
}

test("disabled retains only the current thread, hides history and releases it on cleanup without I/O", async () => {
  const denied = vi.fn(() => { throw new Error("Unexpected external access"); });
  for (const name of ["fetch", "localStorage", "sessionStorage", "indexedDB"]) {
    vi.stubGlobal(name, name === "fetch" ? denied : new Proxy({}, { get: denied }));
  }
  try {
    const adapter = createDisabledSessionAdapter();
    expect(adapter.mode).toBe("disabled");
    const first = await adapter.create(input("A"), "key");
    await adapter.appendMessages(first.id, [message(first.id)]);
    await adapter.update(first.id, { title: "Edited" });
    expect(await adapter.create(input("A"), "key")).toMatchObject({ id: first.id, title: "Edited" });
    expect((await adapter.get(first.id))?.messages).toEqual([message(first.id)]);
    expect(await adapter.list({ limit: 1 })).toEqual({ sessions: [], nextCursor: null });
    await expect(adapter.create(input(" "), "invalid")).rejects.toThrow();
    expect(await adapter.get(first.id)).not.toBeNull();
    const second = await adapter.create(input("B"), "new");
    expect(await adapter.get(first.id)).toBeNull();
    await expect(adapter.appendMessages(first.id, [])).rejects.toThrow(/session/i);
    expect(await adapter.get(second.id)).toMatchObject({ messages: [] });
    adapter.clear();
    expect(await adapter.get(second.id)).toBeNull();
    expect(denied).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("memory isolates instances, creation keys, inputs and returned snapshots including message parts", async () => {
  const adapter = createMemorySessionAdapter({ now: () => 20 });
  expect(adapter.mode).toBe("memory");
  const data = input("Kyoto");
  const created = await adapter.create(data, "key");
  data.tags.length = 0;
  created.modelParameters.temperature = 1;
  const original = message(created.id);
  const result = await adapter.appendMessages(created.id, [original], created.etag);
  original.parts.length = 0;
  const replay = await adapter.create(data, "key");
  expect(replay).toMatchObject({ ...input("Kyoto"), id: created.id, etag: result.etag, updatedAtMs: 20 });
  const page = await adapter.list({ limit: 5 });
  expect(page.sessions).toHaveLength(1);
  page.sessions[0]?.tags.push("changed");
  const snapshot = await adapter.get(created.id);
  snapshot?.messages[0]?.parts.splice(0);
  expect(await adapter.get(created.id)).toEqual({ session: replay, messages: [message(created.id)] });
  expect(await createMemorySessionAdapter().get(created.id)).toBeNull();
  await adapter.delete(created.id);
  expect(await adapter.get(created.id)).toBeNull();
  expect((await adapter.create(input("Again"), "key")).id).not.toBe(created.id);
});

test("memory sorts pins before recency and combines title search, exact tags and archive filters", async () => {
  let time = 40;
  const adapter = createMemorySessionAdapter({ now: () => time });
  const older = await adapter.create(input("Kyoto north"), "a");
  await adapter.create({ ...input("Kyoto south", 30), tags: ["Work"] }, "b");
  const latest = await adapter.create(input("Berlin", 35), "c");
  const tags = ["Rail", "Work"];
  await adapter.update(older.id, { pinned: true, tags });
  tags.length = 0;
  const titles = async (options = {}) =>
    (await adapter.list({ limit: 10, ...options })).sessions.map(record => record.title);
  time = 50;
  await adapter.appendMessages(latest.id, [message(latest.id)]);
  expect(await titles()).toEqual(["Kyoto north", "Berlin", "Kyoto south"]);
  expect(await titles({ query: "  KYOTO ", tag: "Work" })).toEqual(["Kyoto north", "Kyoto south"]);
  expect(await titles({ tag: "Rai" })).toEqual([]);
  expect(await titles({ tag: "Rail" })).toEqual(["Kyoto north"]);
  await adapter.update(older.id, { archived: true, pinned: false, title: "Osaka" });
  expect(await titles()).toEqual(["Berlin", "Kyoto south"]);
  expect(await titles({ archived: true })).toEqual(["Osaka"]);
  expect(await titles({ query: "north" })).toEqual([]);
});

test("cursor pagination keeps ties stable and continues after the anchor is deleted or new rows arrive", async () => {
  const adapter = createMemorySessionAdapter();
  for (let index = 0; index < 10; ++index) await adapter.create(input(String(index)), String(index));
  const all = await adapter.list({ limit: 10 });
  const first = await adapter.list({ limit: 2 });
  expect(first.sessions).toEqual(all.sessions.slice(0, 2));
  const anchor = first.sessions.at(-1);
  if (!anchor || !first.nextCursor) throw new Error("Missing cursor");
  const next = await adapter.list({ limit: 2, cursor: first.nextCursor });
  expect(next.sessions).toEqual(all.sessions.slice(2, 4));
  await adapter.delete(anchor.id);
  await adapter.create(input("Newer", 50), "new");
  expect(await adapter.list({ limit: 8, cursor: first.nextCursor })).toEqual({
    sessions: all.sessions.slice(2), nextCursor: null,
  });
  for (const limit of [0, -1, 1.2, Infinity]) await expect(adapter.list({ limit })).rejects.toThrow(/limit/i);
  await expect(adapter.list({ limit: 1, cursor: "junk" })).rejects.toThrow(/cursor/i);
});

test("invalid updates and message batches fail atomically", async () => {
  const adapter = createMemorySessionAdapter();
  await expect(adapter.create(input("Bad"), " ")).rejects.toThrow();
  const row = await adapter.create(input("One"), "a");
  expect(await adapter.appendMessages(row.id, [])).toEqual({ etag: row.etag });
  const m = message(row.id);
  await expect(adapter.update("missing", { pinned: true })).rejects.toThrow();
  await expect(adapter.update(row.id, { title: " " })).rejects.toThrow();
  await expect(adapter.appendMessages(row.id, [m, message("other", "n")])).rejects.toThrow();
  await expect(adapter.appendMessages(row.id, [m, m])).rejects.toThrow();
  await expect(adapter.appendMessages(row.id, [{ ...m, parentId: "unknown" }])).rejects.toThrow();
  expect(await adapter.get(row.id)).toEqual({ session: row, messages: [] });
  const child = { ...message(row.id, "m2"), parentId: m.id };
  await adapter.appendMessages(row.id, [m, child]);
  await expect(adapter.appendMessages(row.id, [m])).rejects.toThrow();
  expect((await adapter.get(row.id))?.messages).toEqual([m, child]);
});

test("controllers can switch stored threads and reject stale writes until reloaded", async () => {
  const adapter = createMemorySessionAdapter();
  const a = createSessionController({ adapter });
  const b = createSessionController({ adapter });
  await a.createSession();
  expect((await adapter.list({ limit: 1 })).sessions).toEqual([]);
  await a.submitPrompt("First");
  const first = a.getState().session;
  if (!first) throw new Error("No saved session");
  await b.switchSession(first.id);
  await a.updateSession({ pinned: true });
  await expect(b.submitPrompt("Stale")).rejects.toThrow(/conflict/i);
  expect(b.getState().status).toBe("CONFLICT_PAUSED");
  await b.switchSession(first.id);
  await b.submitPrompt("Second");
  await a.createSession();
  await a.submitPrompt("Other");
  await a.switchSession(first.id);
  expect(a.getState().messages).toHaveLength(2);
  expect(a.getState().session?.pinned).toBe(true);
  await a.deleteSession();
  expect((await adapter.list({ limit: 5 })).sessions.map(row => row.title)).toEqual(["Other"]);
});
