import { expect, test, vi } from "vitest";
import {
  createOmniChatStore, getActiveThread, type CanonicalMessage, type OmniChatStore, type OmniChatStoreConfig,
} from "../../../../src/core";

function message(id: string): CanonicalMessage {
  return {
    id, sessionId: id, parentId: null, role: "user", createdAtMs: 0,
    parts: [{ type: "text", id: "text", text: `body ${id}`, isStreaming: false }],
  };
}

function add(store: OmniChatStore, id: string, select = true) {
  store.dispatch({ type: "session/upsert", session: {
    id, title: id, createdAtMs: 0, updatedAtMs: 0, archived: false, pinned: false,
    modelId: null, modelParameters: {}, tags: [],
  } });
  if (select) store.dispatch({ type: "session/select", sessionId: id });
  store.dispatch({ type: "message/append", message: message(id) });
}

function populate(config: Partial<OmniChatStoreConfig> = {}) {
  const store = createOmniChatStore({ instanceId: "cache", ...config });
  for (const id of ["a", "b", "c", "d", "e"]) add(store, id);
  return store;
}

test("switching to an evicted session aborts the active transport before rehydration", async () => {
  const signals: AbortSignal[] = [];
  const store = populate({ rehydrate: id => {
    expect(signals[0]?.aborted).toBe(true);
    return Promise.resolve({ messages: [message(id)] });
  } });
  add(store, "f");
  store.dispatch({ type: "message/append", message: {
    ...message("reply"), sessionId: "f", parentId: "f", role: "assistant",
  } });
  const run = store.startStream({ messageId: "reply", open({ signal }) {
    signals.push(signal);
    return { [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve({ done: true, value: undefined }) }) };
  } });
  store.dispatch({ type: "session/select", sessionId: "f" });
  expect(() => { store.dispatch({ type: "session/select", sessionId: "a" }); }).toThrow(/selectSession/);
  expect(signals[0]?.aborted).toBe(false);
  await store.selectSession("a");
  expect(await run.done).toBe("stopped");
  expect(store.getState().activeSessionId).toBe("a");
});

test("a cache hit updates recency and a miss restores all siblings in one publication", async () => {
  const original = message("b");
  const edited = { ...original, id: "edited" };
  const rehydrate = vi.fn(() => Promise.resolve({ messages: [edited, original] }));
  const store = populate({ rehydrate });
  await store.selectSession("b");
  store.dispatch({ type: "message/edit", messageId: "b", draft: edited });
  for (const id of ["a", "c", "d", "e"]) await store.selectSession(id);
  const before = store.getState();
  add(store, "f");
  const evicted = store.getState();
  expect(rehydrate).not.toHaveBeenCalled();
  expect(evicted.messagesById.b?.parts).toEqual([]);
  expect(evicted.messagesById.edited?.parts).toEqual([]);
  expect(evicted.messagesById.a).toBe(before.messagesById.a);
  expect(before.messagesById.b).toEqual(original);
  expect(evicted.sessionsById.b).toBe(before.sessionsById.b);
  expect(evicted.threadIndex.b).toEqual(["edited"]);
  expect(evicted.sessionOrder).toEqual(["a", "b", "c", "d", "e", "f"]);
  expect(() => { store.dispatch({ type: "session/select", sessionId: "b" }); }).toThrow(/selectSession/);
  expect(() => { store.dispatch({ type: "message/append", message: original }); }).toThrow(/selectSession/);
  expect(() => {
    store.dispatch({ type: "part/upsert", messageId: "b", part: { type: "tool-call", id: "t", toolCallId: "1" } });
  }).toThrow(/selectSession/);
  const listener = vi.fn();
  store.subscribe(listener);
  await store.selectSession("b");
  expect(listener).toHaveBeenCalledTimes(1);
  expect(rehydrate).toHaveBeenCalledWith("b");
  expect(store.getState().messagesById.a?.parts).toEqual([]);
  expect(getActiveThread(store.getState())).toEqual([edited]);
  original.parts.length = 0;
  store.dispatch({ type: "branch/switch", messageId: "b" });
  expect(getActiveThread(store.getState())).toEqual([message("b")]);
});

test("background appends cannot evict the active session or disturb another store", async () => {
  const store = populate({ rehydrate: id => Promise.resolve({ messages: [message(id)] }) });
  const other = populate();
  await store.selectSession("a");
  for (let i = 0; i < 10; i++) add(store, String(i), false);
  expect(getActiveThread(store.getState())).toEqual([message("a")]);
  expect(Object.values(store.getState().messagesById).filter(m => m.parts.length)).toHaveLength(5);
  expect(other.getState().messagesById.b).toEqual(message("b"));
  await store.selectSession(null);
  expect(store.getState().activeSessionId).toBeNull();
  await expect(store.selectSession("missing")).rejects.toThrow(/session/);
});

test("a store without a reload source never discards the only copy", () => {
  const store = populate();
  expect(() => { add(store, "f", false); }).toThrow(/rehydrate/);
  expect(store.getState().messagesById.a).toEqual(message("a"));
  expect(store.getState().messagesById.f).toBeUndefined();
});

test("missing, malformed and failed reads preserve the previous snapshot and permit retry", async () => {
  const a = message("a");
  const rehydrate = vi.fn<NonNullable<OmniChatStoreConfig["rehydrate"]>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ messages: [] })
    .mockResolvedValueOnce({ messages: [message("b")] })
    .mockResolvedValueOnce({ messages: [{ ...a, parts: [{ type: "text", id: "p" }] } as CanonicalMessage] })
    .mockResolvedValueOnce({ messages: [a, a] })
    .mockResolvedValueOnce({ messages: [a] });
  const store = populate({ rehydrate });
  add(store, "f");
  const before = store.getState();
  for (let i = 0; i < 6; i++) {
    await expect(store.selectSession("a")).rejects.toThrow();
    expect(store.getState()).toBe(before);
  }
  await store.selectSession("a");
  expect(getActiveThread(store.getState())).toEqual([a]);
});

test("restores every canonical part type and rejects invalid variants before committing", async () => {
  const rich: CanonicalMessage = { ...message("a"), parts: [
    { id: "1", type: "reasoning", text: "...", status: "thinking", startedAtMs: 0, durationMs: null },
    { id: "2", type: "reasoning", text: "ok", status: "complete", startedAtMs: 1, durationMs: 2 },
    { id: "3", type: "tool-call", toolCallId: "call" },
    { id: "4", type: "a2ui-surface", surfaceId: "view", placement: "inline" },
    { id: "5", type: "attachment", name: "file", mimeType: "text/plain", sizeBytes: 10 },
    { id: "6", type: "attachment", name: "image", mimeType: "image/png", sizeBytes: 20, url: "/image" },
    { id: "7", type: "error", code: "ABORT", message: "cancelled", recoverable: true },
  ] };
  const rehydrate = vi.fn<NonNullable<OmniChatStoreConfig["rehydrate"]>>();
  const store = populate({ rehydrate });
  add(store, "f");
  const before = store.getState();
  for (const invalid of [
    { sessionId: "b" }, { parentId: "b" }, { role: "assistant" }, { parts: null },
    { parts: [{ id: "bad", type: "unknown" }] }, { parts: [{ ...rich.parts[0], status: "bad" }] },
    { parts: [rich.parts[0], rich.parts[0]] }, { parts: [{ ...rich.parts[1], id: "" }] },
  ]) {
    rehydrate.mockResolvedValueOnce({ messages: [{ ...rich, ...invalid } as CanonicalMessage] });
    await expect(store.selectSession("a")).rejects.toThrow(/session message/);
    expect(store.getState()).toBe(before);
  }
  rehydrate.mockResolvedValueOnce({ messages: [rich] });
  await store.selectSession("a");
  expect(getActiveThread(store.getState())).toEqual([rich]);
});

test("a newer selection wins even when it reselects the current session", async () => {
  let finish: (value: { messages: CanonicalMessage[] }) => void = () => { throw new Error("No pending read"); };
  const store = populate({ rehydrate: () => new Promise(resolve => { finish = resolve; }) });
  add(store, "f");
  const pending = store.selectSession("a");
  store.dispatch({ type: "session/select", sessionId: "f" });
  finish({ messages: [message("a")] });
  await pending;
  expect(store.getState().activeSessionId).toBe("f");
  expect(store.getState().messagesById.a?.parts).toEqual([]);
});

test("concurrent reads finish out of order without losing intervening metadata updates", async () => {
  const reads = new Map<string, () => void>();
  const store = populate({ rehydrate: id => new Promise(resolve => {
    reads.set(id, () => { resolve({ messages: [message(id)] }); });
  }) });
  add(store, "f");
  add(store, "g");
  const first = store.selectSession("a");
  const second = store.selectSession("b");
  const session = store.getState().sessionsById.b;
  if (!session) throw new Error("Missing session");
  store.dispatch({ type: "session/upsert", session: { ...session, title: "Renamed" } });
  reads.get("b")?.();
  await second;
  const latest = store.getState();
  reads.get("a")?.();
  await first;
  expect(store.getState()).toBe(latest);
  expect(latest.sessionsById.b?.title).toBe("Renamed");
  expect(getActiveThread(latest)).toEqual([message("b")]);
});
