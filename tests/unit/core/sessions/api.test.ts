import { afterEach, expect, test, vi } from "vitest";
import {
  createApiSessionAdapter, createSessionController, type CanonicalMessage, type SessionCreateInput,
} from "../../../../src/core";

const input: SessionCreateInput = {
  title: "My trip", createdAtMs: 1, updatedAtMs: 1, tags: ["Travel"], pinned: false,
  archived: false, modelId: null, modelParameters: {},
};
const row = { ...input, id: "s" };
const first: CanonicalMessage = {
  sessionId: "s", id: "first", role: "user", parentId: null, createdAtMs: 1,
  parts: [{ type: "text", text: "Hello", id: "body", isStreaming: false }],
};
const snapshot = { session: row, messages: [first] };
const baseUrl = "/api/sessions";
const reply = (data: unknown, etag?: string) =>
  Response.json(data, { headers: etag ? { ETag: etag } : {} });
const failure = (status: number) => new Response("Private details", { status });

function setup() {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const adapter = createApiSessionAdapter({ baseUrl: baseUrl + "/", fetch });
  let sequence = 0;
  const controller = createSessionController({ adapter, nanoid: () => String(++sequence), now: () => 42 });
  return { fetch, adapter, controller };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("list encodes filters and opaque cursors and get restores canonical surfaces and ETags", async () => {
  const { adapter, fetch } = setup();
  expect(adapter.mode).toBe("api");
  fetch.mockResolvedValueOnce(reply({ sessions: [row], nextCursor: "a+/=" }));
  const page = await adapter.list({ limit: 2 });
  expect(page.sessions).toEqual([row]);
  fetch.mockResolvedValueOnce(reply({ sessions: [], nextCursor: null }));
  await adapter.list({ limit: 2, cursor: String(page.nextCursor), archived: false, tag: "A&B", query: "a #b" });
  const target = fetch.mock.calls[1]?.[0];
  if (typeof target !== "string") throw new Error("Missing request URL");
  const url = new URL(target, "https://example.test");
  expect(url.pathname).toBe(baseUrl);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    limit: "2", archived: "false", cursor: "a+/=", tag: "A&B", query: "a #b",
  });
  fetch.mockResolvedValueOnce(failure(404));
  expect(await adapter.get("s/?#")).toBeNull();
  expect(fetch.mock.calls[2]?.[0]).toBe(baseUrl + "/s%2F%3F%23");
  fetch.mockResolvedValueOnce(reply({ ...snapshot, surfaces: [{
    surfaceId: "a", catalogId: "basic", dataModel: {}, sendDataModel: false,
    componentsById: { title: { id: "title", component: "Text" } },
  }] }, '"one"'));
  const loaded = await adapter.get("s");
  expect(loaded?.session.etag).toBe('"one"');
  expect(loaded?.surfaces?.[0]?.componentsById.get("title")?.component).toBe("Text");
});

test("native fetch sends stable create keys, conditional writes and fresh versions through delete", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(reply(row, '"1"'))
    .mockResolvedValueOnce(new Response(null, { status: 204, headers: { ETag: '"2"' } }))
    .mockResolvedValueOnce(reply({ ...row, pinned: true, etag: '"3"' }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  const adapter = createApiSessionAdapter({ baseUrl, headers: { "X-Tenant": "demo" } });
  const c = createSessionController({ adapter });
  const draft = await c.createSession();
  await c.submitPrompt("My trip");
  await c.updateSession({ pinned: true });
  await c.deleteSession();
  expect(fetch.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
    [baseUrl, "POST"], [baseUrl + "/s/messages", "POST"], [baseUrl + "/s", "PATCH"], [baseUrl + "/s", "DELETE"],
  ]);
  const headers = fetch.mock.calls.map(([, init]) => new Headers(init?.headers));
  expect(headers[0]?.get("Idempotency-Key")).toBe(draft.id);
  expect(headers[0]?.get("X-Tenant")).toBe("demo");
  expect(headers[0]?.get("Content-Type")).toBe("application/json");
  expect(headers.map(h => h.get("If-Match"))).toEqual([null, '"1"', '"2"', '"3"']);
  expect(fetch.mock.calls[2]?.[1]?.body).toBe('{"pinned":true}');
  expect(c.getState().status).toBe("DELETED");
});

test("429 and 503 retry with bounded exponential delays and unchanged payloads", async () => {
  vi.useFakeTimers();
  const { adapter, fetch } = setup();
  fetch.mockResolvedValueOnce(failure(429)).mockResolvedValueOnce(failure(503)).mockResolvedValueOnce(reply(row));
  const result = adapter.create(input, "create-key");
  await vi.advanceTimersByTimeAsync(499);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1000);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(await result).toEqual(row);
  for (const [, init] of fetch.mock.calls) {
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBe("create-key");
    expect(init?.body).toBe(JSON.stringify(input));
  }
  fetch.mockImplementation(() => Promise.resolve(failure(503)));
  const exhausted = expect(adapter.list({ limit: 1 })).rejects.toMatchObject({ status: 503 });
  await vi.advanceTimersByTimeAsync(3500);
  await exhausted;
  expect(fetch).toHaveBeenCalledTimes(7);
  expect(vi.getTimerCount()).toBe(0);
});

test("timeouts abort the request and non-transient failures roll back without exposing response bodies", async () => {
  vi.useFakeTimers();
  const { adapter, fetch, controller: c } = setup();
  fetch.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => { reject(new Error("aborted")); });
  }));
  const timed = expect(adapter.get("s")).rejects.toThrow(/timeout/i);
  await vi.advanceTimersByTimeAsync(15000);
  await timed;
  expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  fetch.mockResolvedValueOnce(reply(snapshot)).mockResolvedValueOnce(failure(403));
  await c.switchSession("s");
  const saving = c.updateSession({ pinned: true });
  expect(c.getState().session?.pinned).toBe(true);
  await expect(saving).rejects.toMatchObject({ cause: { status: 403, message: "Session request failed (HTTP 403)" } });
  expect(c.getState()).toMatchObject({ status: "SYNC_ERROR", session: { pinned: false } });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

test("412 pauses optimistic edits and reload fetches the server version without retrying the write", async () => {
  const { fetch, controller: c } = setup();
  await expect(c.resolveConflict("reload")).rejects.toThrow();
  fetch.mockResolvedValueOnce(reply(snapshot, '"1"')).mockResolvedValueOnce(failure(412))
    .mockResolvedValueOnce(reply({ ...snapshot, session: { ...row, title: "Server" } }, '"2"'));
  await c.switchSession("s");
  await expect(c.updateSession({ title: "Local" })).rejects.toThrow(/conflict/i);
  expect(c.getState()).toMatchObject({ status: "CONFLICT_PAUSED", session: row });
  await expect(c.retry()).rejects.toThrow();
  await c.resolveConflict("reload");
  expect(c.getState()).toMatchObject({ status: "ACTIVE_SYNCED", session: { title: "Server", etag: '"2"' } });
  expect(fetch).toHaveBeenCalledTimes(3);
});

test("fork retains unsent text, remaps parent IDs and retries a failed copy without creating another session", async () => {
  const { fetch, controller: c } = setup();
  fetch.mockResolvedValueOnce(reply(snapshot, '"1"')).mockResolvedValueOnce(failure(412))
    .mockResolvedValueOnce(reply({ ...row, id: "fork" }, '"new"')).mockResolvedValueOnce(failure(500))
    .mockResolvedValueOnce(reply({ etag: '"saved"' }));
  await c.switchSession("s");
  await expect(c.submitPrompt("Keep this")).rejects.toThrow();
  expect(c.getState().messages).toEqual([first]);
  await expect(c.resolveConflict("fork")).rejects.toThrow();
  expect(c.getState().session?.id).toBe("s");
  await c.retry();
  const state = c.getState();
  expect(state.session).toMatchObject({ id: "fork", etag: '"saved"' });
  expect(state.messages[0]?.id).not.toBe("first");
  expect(state.messages[1]).toMatchObject({
    sessionId: "fork", parentId: state.messages[0]?.id, parts: [{ text: "Keep this" }],
  });
  expect(fetch.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ messages: state.messages }));
  expect(fetch.mock.calls[4]?.[1]?.body).toBe(fetch.mock.calls[3]?.[1]?.body);
  expect(fetch.mock.calls.filter(([url]) => url === baseUrl)).toHaveLength(1);
});

test("an empty session fork keeps the rejected title and never appends to the original", async () => {
  const { fetch, controller: c } = setup();
  fetch.mockResolvedValueOnce(reply({ session: row, messages: [] })).mockResolvedValueOnce(failure(412))
    .mockResolvedValueOnce(reply({ ...row, id: "other", title: "Local" }));
  await c.switchSession("s");
  await expect(c.updateSession({ title: "Local" })).rejects.toThrow();
  await c.resolveConflict("fork");
  expect(fetch.mock.calls[2]?.[1]?.body).toContain('"title":"Local"');
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(c.getState().session?.id).toBe("other");
});

test("invalid options, unsafe paths, malformed responses and cross-session data fail closed", async () => {
  const { adapter, fetch } = setup();
  expect(() => createApiSessionAdapter({ baseUrl: "" })).toThrow();
  expect(() => createApiSessionAdapter({ baseUrl, timeoutMs: -1 })).toThrow();
  await expect(adapter.get("..")).rejects.toThrow();
  await expect(adapter.list({ limit: 0 })).rejects.toThrow();
  await expect(adapter.create(input, " ")).rejects.toThrow();
  await expect(adapter.appendMessages("other", [first])).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(new Response("not-json"));
  await expect(adapter.get("s")).rejects.toThrow();
  fetch.mockResolvedValueOnce(reply({ sessions: [row], nextCursor: 42 }));
  await expect(adapter.list({ limit: 1 })).rejects.toThrow();
  fetch.mockResolvedValueOnce(reply({ ...row, id: "wrong" }));
  await expect(adapter.update("s", {})).rejects.toThrow();
  for (const data of [
    null, {}, { ...snapshot, session: { ...row, tags: [1] } },
    { ...snapshot, messages: [{ ...first, sessionId: "other" }] },
    { ...snapshot, messages: [{ ...first, parts: [{ type: "text", id: "t" }] }] },
    { ...snapshot, messages: [first, first] },
    { ...snapshot, messages: [{ ...first, parentId: "missing" }] },
    { ...snapshot, messages: [{ ...first, parentId: "next" }, { ...first, id: "next", parentId: first.id }] },
    { ...snapshot, surfaces: [{ surfaceId: "a", componentsById: {} }] },
  ]) {
    fetch.mockResolvedValueOnce(reply(data));
    await expect(adapter.get("s")).rejects.toThrow();
  }
});

test("session model properties accept scalar values and reject nested objects", async () => {
  const { adapter, fetch } = setup();
  const session = { ...row, modelParameters: { custom: "deep", cache: false, weight: 0 } };
  fetch.mockResolvedValueOnce(reply({ session, messages: [] }))
    .mockResolvedValueOnce(reply({ session: { ...row, modelParameters: { nested: {} } }, messages: [] }));
  expect((await adapter.get("s"))?.session.modelParameters).toEqual(session.modelParameters);
  await expect(adapter.get("s")).rejects.toThrow(/invalid/i);
});

test.each(["off", "on"])("session responses preserve %s reasoning", async reasoningEffort => {
  const { adapter, fetch } = setup();
  const session = { ...row, modelParameters: { reasoningEffort } };
  fetch.mockResolvedValueOnce(reply({ session, messages: [] }));
  expect(await adapter.get("s")).toEqual({ session, messages: [] });
});

test("optional model metadata, parent references and unversioned appends round trip", async () => {
  const { adapter, fetch } = setup();
  const session = { ...row, modelId: "demo", modelParameters: { temperature: 0.4, reasoningEffort: "low" } };
  const second = { ...first, modelId: "demo", id: "next", parentId: first.id };
  const data = { session, messages: [first, second] };
  fetch.mockResolvedValueOnce(reply(data))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(reply({})).mockResolvedValueOnce(reply({ etag: 1 }));
  expect(await adapter.get("s")).toEqual(data);
  expect(await adapter.appendMessages("s", [second])).toEqual({});
  expect(await adapter.appendMessages("s", [first])).toEqual({});
  await expect(adapter.appendMessages("s", [first])).rejects.toThrow(/invalid/i);
  fetch.mockResolvedValueOnce(new Response("Deleted", { status: 200 }));
  await adapter.delete("s");
  fetch.mockResolvedValueOnce(new Response("", { status: 200 }));
  expect(await adapter.appendMessages("s", [first])).toEqual({});
});

test("a fork response pointing to the source is rejected before any transcript copy", async () => {
  const { fetch, controller: c } = setup();
  fetch.mockResolvedValueOnce(reply(snapshot)).mockResolvedValueOnce(failure(412)).mockResolvedValueOnce(reply(row));
  await c.switchSession("s");
  await expect(c.deleteSession()).rejects.toThrow(/conflict/i);
  await expect(c.resolveConflict("fork")).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(c.getState().session?.id).toBe("s");
});
