import { expect, test, vi } from "vitest";
import {
  createSessionController, defaultSessionTitle, type SessionRecord, type SessionStorageAdapter,
} from "../../../../src/core";

function session(id: string): SessionRecord {
  return { id, title: id, createdAtMs: 1, updatedAtMs: 1, archived: false, pinned: false,
    tags: [], modelId: null, modelParameters: {}, etag: "v1" };
}

function fixture(generateTitle?: (prompt: string) => Promise<string>) {
  const adapter = {
    mode: "custom",
    list: vi.fn<SessionStorageAdapter["list"]>(),
    get: vi.fn<SessionStorageAdapter["get"]>(id => Promise.resolve({ session: session(id), messages: [] })),
    create: vi.fn<SessionStorageAdapter["create"]>(input => Promise.resolve({ ...session("server"), ...input })),
    appendMessages: vi.fn<SessionStorageAdapter["appendMessages"]>(() => Promise.resolve({ etag: "updated" })),
    update: vi.fn<SessionStorageAdapter["update"]>((id, patch) => Promise.resolve({ ...session(id), ...patch, etag: "v3" })),
    delete: vi.fn<SessionStorageAdapter["delete"]>(() => Promise.resolve()),
  } satisfies SessionStorageAdapter;
  let sequence = 0;
  const controller = createSessionController({
    adapter, now: () => 123, nanoid: () => String(++sequence), ...(generateTitle && { generateTitle }),
  });
  return { ...controller, adapter };
}

test("a lazy draft creates no row until the first user prompt and then adopts the persisted ID", async () => {
  const c = fixture();
  const states: string[] = [];
  const unsubscribe = c.subscribe(() => { states.push(c.getState().status); });
  expect(c.getState().status).toBe("UNINITIALIZED");
  const draft = await c.createSession({ lazy: true });
  expect(draft.id).toBe("draft_1");
  expect(c.getState().status).toBe("DRAFT");
  await expect(c.submitPrompt("  ")).rejects.toThrow(/prompt/);
  expect(c.adapter.create).not.toHaveBeenCalled();
  const saving = c.submitPrompt("  Plan a   trip\nto Kyoto  ");
  expect(c.getState()).toMatchObject({ status: "OPTIMISTIC_DIRTY", messages: [{ role: "user" }] });
  await Promise.all([
    expect(c.submitPrompt("duplicate")).rejects.toThrow(),
    expect(c.switchSession("other")).rejects.toThrow(),
  ]);
  await saving;
  expect(c.adapter.create).toHaveBeenCalledWith(expect.objectContaining({ title: "Plan a trip to Kyoto" }), "draft_1");
  const first = c.getState().messages[0];
  expect(first).toMatchObject({ sessionId: "server", parentId: null, parts: [{ text: "  Plan a   trip\nto Kyoto  " }] });
  expect(c.adapter.appendMessages).toHaveBeenCalledWith("server", [first], "v1");
  expect(c.getState()).toMatchObject({ status: "ACTIVE_SYNCED", session: { id: "server", etag: "updated" } });
  await c.submitPrompt("More");
  expect(c.getState().messages[1]?.parentId).toBe(first?.id);
  expect(c.adapter.appendMessages).toHaveBeenLastCalledWith("server", [c.getState().messages[1]], "updated");
  expect(c.adapter.create).toHaveBeenCalledOnce();
  unsubscribe();
  expect(states).toContain("OPTIMISTIC_DIRTY");
});

test("titles stop at 48 whole graphemes and a backend event can supersede the first-turn hook", async () => {
  const title = "👨‍👩‍👧‍👦".repeat(46) + "e\u0301🇮🇳";
  expect(defaultSessionTitle(title + "x")).toBe(title);
  expect(defaultSessionTitle("  \n ")).toBe("New chat");
  const hook = vi.fn(() => Promise.resolve("Custom title"));
  const c = fixture(hook);
  await c.createSession();
  await c.submitPrompt("Weather?");
  await c.submitPrompt("Tomorrow?");
  expect(hook).toHaveBeenCalledExactlyOnceWith("Weather?");
  expect(c.getState().session?.title).toBe("Custom title");
  c.applyTitleUpdate({ type: "session-title-updated", sessionId: "server", title: "Forecast" });
  c.applyTitleUpdate({ type: "session-title-updated", sessionId: "other", title: "Wrong" });
  expect(c.getState().session?.title).toBe("Forecast");
});

test("production IDs are URL-safe and an eager session is created only once", async () => {
  const { adapter } = fixture();
  const c = createSessionController({ adapter });
  expect((await c.createSession()).id).toMatch(/^draft_[a-zA-Z0-9_-]{21}$/);
  await c.createSession({ lazy: false });
  expect(c.getState().status).toBe("ACTIVE_SYNCED");
  await c.submitPrompt("First");
  expect(c.getState().session?.title).toBe("First");
  expect(adapter.create).toHaveBeenCalledOnce();
});

test("retry reuses the create key and never recreates a session after a failed append", async () => {
  const c = fixture();
  await c.createSession();
  c.adapter.create.mockRejectedValueOnce(new Error("offline"));
  c.adapter.appendMessages.mockRejectedValueOnce(new Error("offline"));
  await expect(c.submitPrompt("First")).rejects.toThrow();
  expect(c.getState()).toMatchObject({ status: "SYNC_ERROR", session: { id: "draft_1" }, messages: [] });
  await expect(c.retry()).rejects.toThrow();
  expect(c.getState()).toMatchObject({ status: "SYNC_ERROR", session: { id: "server" }, messages: [] });
  await c.retry();
  expect(c.adapter.create.mock.calls.map(([, key]) => key)).toEqual(["draft_1", "draft_1"]);
  expect(c.adapter.appendMessages.mock.calls[0]).toEqual(c.adapter.appendMessages.mock.calls[1]);
  expect(c.getState().messages).toHaveLength(1);
  await expect(c.retry()).rejects.toThrow();
});

test("a 412 rolls back optimistic changes and pauses writes until a reload", async () => {
  const c = fixture();
  await c.switchSession("s");
  c.adapter.update.mockRejectedValueOnce({ status: 412 });
  const writing = c.updateSession({ title: "Renamed", pinned: true });
  expect(c.getState()).toMatchObject({ status: "OPTIMISTIC_DIRTY", session: { pinned: true } });
  await expect(writing).rejects.toThrow();
  expect(c.adapter.update).toHaveBeenCalledWith("s", { title: "Renamed", pinned: true }, "v1");
  expect(c.getState()).toMatchObject({ status: "CONFLICT_PAUSED", session: { title: "s", pinned: false } });
  await expect(c.submitPrompt("No")).rejects.toThrow();
  await expect(c.retry()).rejects.toThrow();
  await c.switchSession("s");
  expect(c.getState().status).toBe("ACTIVE_SYNCED");
});

test("fork rejects an incomplete custom transcript before writing any rows", async () => {
  const c = fixture();
  c.adapter.get.mockResolvedValueOnce({ session: session("s"), messages: [
    { id: "m", sessionId: "s", parentId: "missing", role: "user", parts: [], createdAtMs: 1 },
  ] });
  await c.switchSession("s");
  c.adapter.update.mockRejectedValueOnce({ status: 412 });
  await expect(c.updateSession({ pinned: true })).rejects.toThrow();
  await expect(c.resolveConflict("fork")).rejects.toThrow(/reference/);
  expect(c.adapter.create).not.toHaveBeenCalled();
});

test("archive, unarchive and delete enforce allowed states and remove deleted content", async () => {
  const c = fixture();
  await expect(c.submitPrompt("No")).rejects.toThrow();
  await expect(c.deleteSession()).rejects.toThrow();
  await c.createSession();
  await c.deleteSession();
  expect(c.adapter.delete).not.toHaveBeenCalled();
  await c.switchSession("s");
  await c.updateSession({ archived: true });
  expect(c.getState().status).toBe("ARCHIVED");
  await expect(c.updateSession({ pinned: true })).rejects.toThrow();
  await expect(c.submitPrompt("No")).rejects.toThrow();
  await c.updateSession({ archived: false });
  expect(c.getState().status).toBe("ACTIVE_SYNCED");
  await c.submitPrompt("Next");
  await c.deleteSession();
  expect(c.adapter.delete).toHaveBeenCalledWith("s");
  expect(c.getState()).toMatchObject({ status: "DELETED", session: null, messages: [] });
  await expect(c.updateSession({ pinned: true })).rejects.toThrow();
});

test("late reads cannot replace a newer selection, missing sessions can retry, and foreign messages are rejected", async () => {
  const c = fixture();
  await expect(c.switchSession(" ")).rejects.toThrow();
  let resolveRead: (value: null) => void = () => { throw new Error("No pending read"); };
  c.adapter.get.mockImplementationOnce(() => new Promise(resolve => { resolveRead = resolve; }));
  const first = c.switchSession("old");
  expect(c.getState().status).toBe("SWITCHING");
  await c.switchSession("current");
  resolveRead(null);
  await first;
  expect(c.getState().session?.id).toBe("current");
  c.adapter.get.mockResolvedValueOnce(null);
  await expect(c.switchSession("next")).rejects.toThrow();
  expect(c.getState().status).toBe("SYNC_ERROR");
  await c.retry();
  expect(c.getState().session?.id).toBe("next");
  c.adapter.get.mockResolvedValueOnce({ session: session("wrong"), messages: [
    { id: "m", sessionId: "foreign", parentId: null, role: "user", parts: [], createdAtMs: 1 },
  ] });
  await expect(c.switchSession("wrong")).rejects.toThrow();
  expect(c.getState().session?.id).toBe("next");
});

test("backend titles survive pending writes without committing rejected optimistic changes", async () => {
  const c = fixture();
  await c.switchSession("s");
  c.adapter.update.mockRejectedValueOnce(new Error("network"));
  const writing = c.updateSession({ pinned: true });
  c.applyTitleUpdate({ type: "session-title-updated", sessionId: "s", title: "Fresh" });
  await expect(writing).rejects.toThrow();
  expect(c.getState().session).toMatchObject({ pinned: false, title: "Fresh" });
  await c.retry();
  expect(c.getState().session).toMatchObject({ pinned: true, title: "Fresh" });
  await c.switchSession("s");
  c.adapter.appendMessages.mockResolvedValueOnce({});
  const sending = c.submitPrompt("Hello");
  c.applyTitleUpdate({ type: "session-title-updated", sessionId: "s", title: "Received" });
  await sending;
  expect(c.getState().session).toMatchObject({ title: "Received", etag: "v1" });
});

test("a superseded successful read cannot replace a draft, and blank generated titles fall back", async () => {
  const c = fixture(() => Promise.resolve("  "));
  const first = c.switchSession("s");
  await c.createSession();
  await first;
  expect(c.getState().status).toBe("DRAFT");
  await c.submitPrompt("First");
  expect(c.getState().session?.title).toBe("First");
  await expect(c.submitPrompt("Unknown", "missing")).rejects.toThrow();
  await c.submitPrompt("Second");
  await c.submitPrompt("Sibling", "msg_2");
  expect(c.getState().messages.at(-1)?.parentId).toBe("msg_2");
});
