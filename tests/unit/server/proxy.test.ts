import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createOmniChatHandler, type UpstreamContext } from "../../../src/server";

const backendUrl = "https://agent.example/v1";
const url = "https://host.example/api/chat?stream=true";
const fetchMock = vi.fn<(request: Request) => Promise<Response>>();
const encoder = new TextEncoder();

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(() => Promise.resolve(new Response("ok")));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("resolves credentials per validated request and keeps the backend and identity fixed", async () => {
  const resolveUpstream = vi.fn(({ identity, request, url: target }: UpstreamContext) => {
    expect(target).toBe(backendUrl + "/chat?stream=true");
    expect(request.headers.has("x-user-id")).toBe(false);
    if (!identity?.tenantId) throw new Error("Missing tenant");
    return Promise.resolve({ headers: { Authorization: "Bearer " + identity.tenantId, "x-api-key": "server-key" } });
  });
  const handle = createOmniChatHandler({
    backendUrl, resolveUpstream, identitySigningKey: "s".repeat(32),
    authenticate: request => ({ userId: "alice", tenantId: request.headers.get("x-test-tenant") ?? "", roles: [] }),
    rateLimit: ({ identity }) => ({ allowed: identity?.tenantId !== "denied" }), allowedModels: ["demo"],
  });
  const send = (tenant: string, model = "demo") => handle(new Request(url, {
    method: "POST", body: JSON.stringify({ model }), headers: {
      "x-test-tenant": tenant, "x-user-id": "spoof", authorization: "Bearer client", "x-api-key": "client",
    },
  }));
  expect((await send("denied")).status).toBe(429);
  expect((await send("team", "blocked")).status).toBe(403);
  expect(resolveUpstream).not.toHaveBeenCalled();
  fetchMock.mockImplementation(request => Promise.resolve(new Response("ok", { headers: {
    authorization: request.headers.get("authorization") ?? "", "X-Api-Key": "server-key", etag: "current",
  } })));
  for (const response of await Promise.all([send("one"), send("two")])) {
    expect(response.status).toBe(200);
    expect(response.headers.has("authorization")).toBe(false);
    expect(response.headers.has("x-api-key")).toBe(false);
    expect(response.headers.get("etag")).toBe("current");
  }
  expect(resolveUpstream).toHaveBeenCalledTimes(2);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const [request] of fetchMock.mock.calls) {
    expect(request.redirect).toBe("manual");
    expect(request.headers.get("x-user-id")).toBe("alice");
    expect(request.headers.get("authorization")).toBe("Bearer " + (request.headers.get("x-tenant-id") ?? ""));
    expect(request.headers.get("x-api-key")).toBe("server-key");
    expect(await request.json()).toEqual({ model: "demo" });
  }
});

test("invalid upstream configuration fails closed without disclosing secrets", async () => {
  for (const resolveUpstream of [
    () => { throw new Error("private"); },
    () => ({ headers: { "X-User-Id": "private" } }),
    () => ({ headers: { Host: "private" } }),
    () => ({ headers: { Authorization: "" } }),
    () => ({ headers: undefined as unknown as Headers }),
  ]) {
    const result = await createOmniChatHandler({ backendUrl, resolveUpstream })(new Request(url));
    expect(result.status).toBe(500);
    expect(await result.text()).not.toContain("private");
  }
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each(["text/event-stream", "application/x-ndjson"])("streams %s incrementally without decoding or buffering", async type => {
  vi.useFakeTimers();
  const client = new AbortController();
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(controller) { source = controller; } });
  fetchMock.mockResolvedValueOnce(new Response(body, {
    status: 202, statusText: "Accepted", headers: { "content-type": type + "; charset=utf-8" },
  }));
  const response = await createOmniChatHandler({ backendUrl })(new Request(url, { signal: client.signal }));
  expect(response.status).toBe(202);
  expect(response.statusText).toBe("Accepted");
  expect(response.headers.get("content-type")).toBe(type + "; charset=utf-8");
  if (!response.body) throw new Error("Missing stream");
  const reader = response.body.getReader();
  const bytes = encoder.encode(type === "text/event-stream" ? "data: 🌍\n\n" : '{"text":"🌍"}\n');
  const split = bytes.indexOf(240) + 1;
  source.enqueue(bytes.slice(0, split));
  expect((await reader.read()).value).toEqual(bytes.slice(0, split));
  await vi.advanceTimersByTimeAsync(60_000);
  source.enqueue(bytes.slice(split));
  expect((await reader.read()).value).toEqual(bytes.slice(split));
  source.close();
  expect((await reader.read()).done).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  client.abort();
  expect(fetchMock.mock.lastCall?.[0].signal.aborted).toBe(false);
});

test("client abort before dispatch or while awaiting headers stops the request", async () => {
  const resolveUpstream = vi.fn(() => ({ headers: {} }));
  const handle = createOmniChatHandler({ backendUrl, resolveUpstream });
  const client = new AbortController();
  expect((await handle(new Request(url, { signal: AbortSignal.abort() }))).status).toBe(499);
  expect(resolveUpstream).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockImplementationOnce(request => new Promise((_, reject) => {
    request.signal.addEventListener("abort", () => { reject(new Error("cancelled")); }, { once: true });
    client.abort();
  }));
  expect((await handle(new Request(url, { signal: client.signal }))).status).toBe(499);
  expect(fetchMock.mock.lastCall?.[0].signal.aborted).toBe(true);
});

test("a response arriving concurrently with a disconnect cannot resume the stream", async () => {
  const client = new AbortController();
  fetchMock.mockImplementationOnce(() => {
    client.abort();
    return Promise.resolve(new Response("late"));
  });
  const result = await createOmniChatHandler({ backendUrl })(new Request(url, { signal: client.signal }));
  await expect(result.text()).rejects.toMatchObject({ name: "AbortError" });
});

test.each(["request", "reader"])("aborting the %s cancels a live upstream stream", async cause => {
  const client = new AbortController();
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(encoder.encode("data: first\n\n")); }, cancel,
  });
  fetchMock.mockResolvedValueOnce(new Response(body, { headers: { "content-type": "text/event-stream" } }));
  const response = await createOmniChatHandler({ backendUrl })(new Request(url, { signal: client.signal }));
  const signal = fetchMock.mock.lastCall?.[0].signal;
  if (!response.body || !signal) throw new Error("Missing stream or upstream signal");
  const reader = response.body.getReader();
  expect((await reader.read()).done).toBe(false);
  if (cause === "request") {
    client.abort();
    expect(signal.aborted).toBe(true);
    await expect(reader.read()).rejects.toMatchObject({ name: "AbortError" });
  } else {
    await reader.cancel();
  }
  await vi.waitFor(() => { expect(signal.aborted).toBe(true); });
  expect(cancel).toHaveBeenCalledOnce();
});

test("a disconnect releases the backend even when the downstream stops reading", async () => {
  const client = new AbortController();
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(encoder.encode("pending")); }, cancel,
  });
  fetchMock.mockResolvedValueOnce(new Response(body));
  const response = await createOmniChatHandler({ backendUrl })(new Request(url, { signal: client.signal }));
  client.abort();
  expect(fetchMock.mock.lastCall?.[0].signal.aborted).toBe(true);
  await vi.waitFor(() => { expect(cancel).toHaveBeenCalledOnce(); });
  await expect(response.text()).rejects.toMatchObject({ name: "AbortError" });
});

test("passes through bodyless replies and propagates upstream read failures", async () => {
  const handle = createOmniChatHandler({ backendUrl });
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect((await handle(new Request(url))).status).toBe(204);
  const body = new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error("lost connection")); } });
  fetchMock.mockResolvedValueOnce(new Response(body));
  await expect((await handle(new Request(url))).text()).rejects.toThrow("lost connection");
});
