import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createOmniChatHandler, type RateLimitContext } from "../../../src/server";

const backendUrl = "https://backend.example";
const url = "https://host.example/api/chat";
const post = (body: BodyInit, headers?: HeadersInit) =>
  new Request(url, { method: "POST", body, duplex: "half", headers } as RequestInit);
const json = (value: unknown, type = "application/json") => post(JSON.stringify(value), { "content-type": type });
const upstream = vi.fn<(request: Request) => Promise<Response>>();
const identity = { userId: "alice", tenantId: "team", roles: ["member"] };

beforeEach(() => {
  upstream.mockReset().mockImplementation(() => Promise.resolve(new Response("ok")));
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => { vi.unstubAllGlobals(); });

test("limits trusted identities after authentication and before body validation", async () => {
  const rateLimit = vi.fn(async ({ request, identity: claims }: RateLimitContext) => {
    expect(request.headers.has("x-user-id")).toBe(false);
    expect(request.bodyUsed).toBe(false);
    expect(claims).toEqual(identity);
    return Promise.resolve({ allowed: false, retryAfterSeconds: 2.2 });
  });
  const handle = createOmniChatHandler({
    backendUrl, rateLimit, maxBodyBytes: 1, identitySigningKey: "k".repeat(32),
    authenticate: request => request.headers.has("authorization") ? identity : null,
  });
  expect((await handle(json({}))).status).toBe(401);
  expect(rateLimit).not.toHaveBeenCalled();
  const response = await handle(post("too big", {
    "x-user-id": "mallory", authorization: "Bearer test", origin: new URL(url).origin,
  }));
  expect(rateLimit).toHaveBeenCalledOnce();
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("3");
  expect(response.headers.get("access-control-expose-headers")).toContain("Retry-After");
  expect(upstream).not.toHaveBeenCalled();
});

test("supports legacy identities and fails closed on anonymous denial or limiter failure", async () => {
  const handle = createOmniChatHandler({ backendUrl, identifyUser: () => ({ id: "legacy" }),
    rateLimit: ctx => ({ allowed: ctx.identity?.userId === "legacy" }) });
  expect((await handle(json({}))).status).toBe(200);
  for (const retryAfterSeconds of [NaN, -1, 0]) {
    const deny = createOmniChatHandler({ backendUrl, rateLimit: ctx => ({ allowed: !!ctx.identity, retryAfterSeconds }) });
    const result = await deny(new Request(url));
    expect(result.status).toBe(429);
    expect(result.headers.get("retry-after")).toBe("1");
  }
  const failed = createOmniChatHandler({ backendUrl, rateLimit: () => { throw new Error("private"); } });
  const response = await failed(new Request(url));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("private");
  expect(upstream).toHaveBeenCalledOnce();
});

test("the default cap counts bytes and allows exactly 2 MiB", async () => {
  const handle = createOmniChatHandler({ backendUrl });
  const exact = "é".repeat(1024 * 1024);
  expect((await handle(post(exact))).status).toBe(200);
  expect((await handle(post(exact + "!"))).status).toBe(413);
  expect(upstream).toHaveBeenCalledOnce();
  for (const maxBodyBytes of [-1, 1.2, Infinity]) {
    expect(() => createOmniChatHandler({ maxBodyBytes })).toThrow(/maxBodyBytes/);
  }
});

test("enforces declared and actual lengths and cancels an oversized chunked body", async () => {
  const handle = createOmniChatHandler({ backendUrl, maxBodyBytes: 4 });
  expect((await handle(post("a", { "content-length": "5" }))).status).toBe(413);
  const cancel = vi.fn();
  const input = new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array([97])); }, cancel,
  });
  expect((await handle(post(input, { "content-length": "1" }))).status).toBe(413);
  expect(cancel).toHaveBeenCalledOnce();
  expect(input.locked).toBe(false);
  expect(upstream).not.toHaveBeenCalled();
});

test("rejects incomplete streams, malformed JSON, invalid UTF-8 and unsupported compression", async () => {
  const handle = createOmniChatHandler({ backendUrl });
  const broken = new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error("private")); } });
  for (const input of [post(broken), post("{"), post("invalid", { "content-type": "application/problem+json" }),
    post(new Uint8Array([255]), { "content-type": "application/json" })]) {
    expect((await handle(input)).status).toBe(400);
  }
  expect((await handle(post("{}", { "content-encoding": "gzip" }))).status).toBe(415);
  expect(upstream).not.toHaveBeenCalled();
});

test("applies an exact model allowlist to all query and body selections without rewriting payloads", async () => {
  expect(() => createOmniChatHandler({ allowedModels: [" "] })).toThrow(/allowedModels/);
  const allowedModels = ["a"];
  const handle = createOmniChatHandler({ backendUrl, allowedModels });
  allowedModels.push("b");
  const body = ' { "model": "a", "forwardedProps": { "modelId": "a" } } ';
  expect((await handle(post(body, { "content-encoding": "identity" }))).status).toBe(200);
  expect(await upstream.mock.lastCall?.[0].text()).toBe(body);
  for (const input of [new Request(url + "?model=a&model=b"), new Request(url + "?modelId=b"),
    json({ modelId: "A" }), json({ model: null }), json({ model: "a", modelId: "b" }),
    json({ forwardedProps: { modelId: "b" } }), post('{"model":"b"}'), post('\uFEFF{"model":"b"}'),
    post('[{"model":"b"}]'), json([{}, { model: "b" }])]) {
    expect((await handle(input)).status).toBe(403);
  }
  expect((await handle(post("model=b"))).status).toBe(415);
  expect(upstream).toHaveBeenCalledOnce();
  const none = createOmniChatHandler({ backendUrl, allowedModels: [] });
  expect((await none(json({ model: "a" }))).status).toBe(403);
  expect((await none(json({ messages: [] }))).status).toBe(200);
});

test("preserves opaque bodies when no model restrictions apply", async () => {
  const handle = createOmniChatHandler({ backendUrl });
  const bytes = new Uint8Array([255, 0, 11, 19]);
  expect((await handle(post(bytes))).status).toBe(200);
  expect(await upstream.mock.lastCall?.[0].bytes()).toEqual(bytes);
  expect((await handle(json([null]))).status).toBe(200);
});

const action = { name: "save", surfaceId: "form", sourceComponentId: "submit", timestamp: "2026-01-01T12:00:00Z", context: {} };
const envelope = { version: "1.0", action };
const invalid = { ...envelope, action: { ...action, timestamp: "yesterday" } };
const a2a = (data: unknown, mimeType = "application/a2ui+json") => ({
  jsonrpc: "2.0", method: "SendMessage", params: { message: { parts: [{ metadata: { mimeType }, data }] } },
});
const mcp = (name: string, args: unknown) => ({ jsonrpc: "2.0", method: "tools/call", params: { name, arguments: args } });

test("rejects invalid renderer events in direct, AG-UI, A2A and MCP requests", async () => {
  const handle = createOmniChatHandler({ backendUrl });
  for (const data of [invalid, { action }, { version: "1.0", error: {} }, { version: "1.0", callAgentFunction: {} },
    { version: "1.0", rendererFunctionResponse: {} }, { envelope: invalid }, { envelope: null },
    a2a([envelope, invalid]), a2a([]), mcp("a2ui_action", {}), mcp("a2ui_error", {}),
    mcp("a2ui_call_function", {}), mcp("a2ui_function_response", {})]) {
    expect((await handle(json(data))).status).toBe(400);
  }
  expect((await handle(json({}, "application/a2ui+json"))).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});

test("passes validated envelopes and unrelated protocol data unchanged", async () => {
  const handle = createOmniChatHandler({ backendUrl });
  const response = { functionCallId: "fn", value: null };
  const call = { surfaceId: "form", functionCallId: "fn", callFunction: { "@call": "lookup", catalogId: "https://example.com", args: {} } };
  for (const data of [envelope, { envelope, metadata: {} }, { version: "1.0", rendererFunctionResponse: response },
    { version: "1.0", callAgentFunction: call }, a2a([envelope]), a2a(invalid, "application/json"),
    mcp("a2ui_action", action), mcp("a2ui_function_response", response), mcp("other", {})]) {
    expect((await handle(json(data))).status).toBe(200);
    expect(await upstream.mock.lastCall?.[0].json()).toEqual(data);
  }
  expect((await handle(json([envelope], "application/a2ui+json; charset=UTF-8"))).status).toBe(200);
});
