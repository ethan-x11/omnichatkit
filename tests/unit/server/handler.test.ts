import { sign } from "hono/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createOmniChatHandler, serveOmniChat, type OmniChatServerOptions } from "../../../src/server";

const backendUrl = "https://rail.example/v1/";
const upstream = vi.fn<(request: Request) => Promise<Response>>();
const request = (path = "/api/chat", init?: RequestInit) => new Request("https://host.example" + path, init);

beforeEach(() => {
  upstream.mockReset().mockImplementation(() => Promise.resolve(new Response("ok")));
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("the App Router methods share a standalone Fetch handler and forward the original body", async () => {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- Verify existing App Router exports.
  const routes = serveOmniChat({ backendUrl });
  expect(Object.keys(routes)).toEqual(["GET", "POST", "PATCH", "PUT", "DELETE"]);
  expect(new Set(Object.values(routes)).size).toBe(1);
  for (const [method, handle] of Object.entries(routes)) {
    const body = method === "GET" ? null : "body for " + method;
    const response = handle(request("/api/sessions/a%2Fb?q=a%20b&q=c", { method, body }));
    expect(response).toBeInstanceOf(Promise);
    expect(await (await response).text()).toBe("ok");
    const forwarded = upstream.mock.lastCall?.[0];
    expect(forwarded?.url).toBe("https://rail.example/v1/sessions/a%2Fb?q=a%20b&q=c");
    expect(forwarded?.method).toBe(method);
    expect(await forwarded?.text()).toBe(body ?? "");
    expect(forwarded?.redirect).toBe("manual");
  }
});

test("accepts the proxied request that the Next.js App Router passes to a route", async () => {
  const handler = createOmniChatHandler({ backendUrl, maxBodyBytes: 5 });
  const origin = "http://127.0.0.1:3000";
  const next = (body: BodyInit) => new Request(origin + "/api/chat", { method: "POST", body, duplex: "half",
    headers: { origin, "x-user-id": "spoof" } } as RequestInit);
  // Next.js normalizes loopback addresses in url but not in a clone.
  const wrap = (native: Request) => new Proxy(native, { get(target, key) {
    if (key === "url") return target.url.replace("127.0.0.1", "localhost");
    const value: unknown = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) as unknown : value;
  } });
  const native = next("hello");
  expect((await handler(wrap(native))).status).toBe(200);
  const forwarded = upstream.mock.lastCall?.[0];
  expect(forwarded?.method).toBe("POST");
  expect(forwarded?.headers.has("x-user-id")).toBe(false);
  expect(await forwarded?.text()).toBe("hello");
  expect(native.headers.get("x-user-id")).toBe("spoof");
  // Rejecting an endless upload must stop it rather than wait for the unread copy.
  const cancel = vi.fn();
  const endless = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(4)); }, cancel });
  expect((await handler(wrap(next(endless)))).status).toBe(413);
  expect(cancel).toHaveBeenCalledOnce();
});

test("A2A and MCP headers pass browser preflight and reach the backend", async () => {
  const handler = createOmniChatHandler({ backendUrl, cors: { origins: ["https://chat.example"] } });
  const protocol = { "a2a-version": "1.0", "x-a2a-extensions": "urn:a2ui", "mcp-protocol-version": "2026-07-28",
    "mcp-method": "tools/call", "mcp-name": "rail_chat" };
  const origin = "https://chat.example";
  const preflight = await handler(request("/api/chat", { method: "OPTIONS", headers: { origin,
    "access-control-request-method": "POST", "access-control-request-headers": Object.keys(protocol).join(",") } }));
  expect(preflight.status).toBe(204);
  await handler(request("/api/chat", { method: "POST", body: "{}", headers: { origin, ...protocol, "x-other": "dropped" } }));
  const headers = upstream.mock.lastCall?.[0].headers;
  expect(Object.fromEntries(Object.keys(protocol).map(name => [name, headers?.get(name)]))).toEqual(protocol);
  expect(headers?.has("x-other")).toBe(false);
});

test("a literal mount matches its root and descendants only, keeping the configured origin", async () => {
  const handler = createOmniChatHandler({ backendUrl, basePath: "/api/v1.0/" });
  for (const path of ["/", "/api/v1.00", "/api/v1x0", "/api/v1.0%2Fchat"]) {
    expect((await handler(request(path))).status).toBe(404);
  }
  expect(upstream).not.toHaveBeenCalled();
  await handler(request("/api/v1.0"));
  await handler(request("/api/v1.0//other.example/chat"));
  expect(upstream.mock.calls.map(([req]) => req.url)).toEqual([
    "https://rail.example/v1/", "https://rail.example/v1//other.example/chat",
  ]);
});

test("root-mounted handlers pass through status, headers and response streams", async () => {
  const handler = createOmniChatHandler({ backendUrl: "https://rail.example", basePath: "/" });
  const result = new Response("data: ready\n\n", { status: 202, headers: { "content-type": "text/event-stream" } });
  upstream.mockResolvedValueOnce(result);
  const response = await handler(request("/events"));
  expect(upstream.mock.lastCall?.[0].url).toBe("https://rail.example/events");
  expect(response.status).toBe(202);
  expect(response.headers.get("content-type")).toBe("text/event-stream");
  expect(response.body).not.toBe(result.body);
  expect(await response.text()).toBe("data: ready\n\n");
});

test.each(["OPTIONS", "HEAD"])("unsupported %s requests never reach the backend", async method => {
  const response = await createOmniChatHandler({ backendUrl })(request("/api", { method }));
  expect(response.status).toBe(405);
  expect(response.headers.get("allow")).toBe("GET, POST, PATCH, PUT, DELETE");
  expect(upstream).not.toHaveBeenCalled();
});

test("missing or malformed settings never turn the handler into an open proxy", async () => {
  expect((await createOmniChatHandler()(request())).status).toBe(503);
  for (const value of ["", "relative", "file:///demo", "https://u:p@example.com", backendUrl + "?key=value", backendUrl + "#anchor"]) {
    expect(() => createOmniChatHandler({ backendUrl: value })).toThrow(/backendUrl/);
  }
  for (const basePath of ["", "chat", "//", "/a/../b", "/.", "/api/*", "/:id"]) {
    expect(() => createOmniChatHandler({ basePath })).toThrow(/basePath/);
  }
  expect(() => createOmniChatHandler({ security: { apiKey: "" } })).toThrow(/credential/);
  expect(upstream).not.toHaveBeenCalled();
});

test("only protocol headers and trusted identity are forwarded, independently on each request", async () => {
  const handler = createOmniChatHandler({ backendUrl, identifyUser: req =>
    req.headers.has("cookie") ? Promise.resolve({ id: "alice", name: "Alice" }) : {} });
  const headers = {
    "x-user-id": "spoof", "x-user-name": "Bob", "x-tenant-id": "spoof", "x-api-key": "private",
    authorization: "Bearer private", "content-type": "application/json", "idempotency-key": "unique",
    accept: "text/event-stream", "if-match": "v1", "last-event-id": "4",
  };
  await Promise.all([handler(request("/api/a", { headers: { ...headers, cookie: "session=alice" } })),
    handler(request("/api/b", { headers }))]);
  const byPath = new Map(upstream.mock.calls.map(([req]) => [new URL(req.url).pathname, Object.fromEntries(req.headers)]));
  const common = { accept: "text/event-stream", "content-type": "application/json", "idempotency-key": "unique",
    "if-match": "v1", "last-event-id": "4" };
  expect(byPath.get("/v1/a")).toEqual({ ...common, "x-user-id": "alice", "x-user-name": "Alice" });
  expect(byPath.get("/v1/b")).toEqual(common);
});

test("legacy custom middleware runs in order before API key and bearer checks", async () => {
  const order: string[] = [];
  const security: OmniChatServerOptions["security"] = {
    apiKey: "key", bearerToken: value => Promise.resolve(value === "token"),
    customMiddleware: [
      async (_, next) => { order.push("first"); await next(); },
      async (_, next) => { order.push("second"); await next(); },
    ],
  };
  const handler = createOmniChatHandler({ backendUrl, security });
  const send = (headers: HeadersInit) => handler(request("/api/chat", { headers }));
  expect((await send({})).status).toBe(401);
  expect(order).toEqual(["first", "second"]);
  expect((await send({ "x-api-key": "wrong" })).status).toBe(401);
  expect((await send({ "x-api-key": "key", authorization: "Basic token" })).status).toBe(401);
  expect((await send({ "x-api-key": "key", authorization: "Bearer other" })).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
  expect((await send({ "x-api-key": "key", authorization: "Bearer token" })).status).toBe(200);
  expect(upstream).toHaveBeenCalledOnce();
});

test("a single legacy middleware may end a request before identity lookup", async () => {
  const identifyUser = vi.fn(() => ({ id: "test" }));
  const handler = createOmniChatHandler({ backendUrl, identifyUser,
    security: { customMiddleware: context => Promise.resolve(context.text("Denied", 403)) } });
  expect((await handler(request())).status).toBe(403);
  expect(identifyUser).not.toHaveBeenCalled();
  expect(upstream).not.toHaveBeenCalled();
});

test("legacy JWT settings verify a signed token before forwarding", async () => {
  const secret = "local-test-key-for-omnichatkit-only";
  const handler = createOmniChatHandler({ backendUrl, security: { jwt: { secret, alg: "HS256" } } });
  const send = (token: string) => handler(request("/api/chat", { headers: { authorization: "Bearer " + token } }));
  expect((await send("invalid")).status).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
  expect((await send(await sign({ sub: "demo" }, secret, "HS256"))).status).toBe(200);
  expect(upstream.mock.lastCall?.[0].headers.has("authorization")).toBe(false);
});

test("unexpected hook and upstream failures do not disclose implementation details", async () => {
  const failed = createOmniChatHandler({ backendUrl, identifyUser() { throw new Error("private identity"); } });
  const response = await failed(request());
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("private");
  expect(upstream).not.toHaveBeenCalled();
  upstream.mockRejectedValueOnce(new Error("private backend"));
  const unavailable = await createOmniChatHandler({ backendUrl })(request());
  expect(unavailable.status).toBe(502);
  expect(await unavailable.text()).not.toContain("private");
});

test("the header deadline cancels a stalled backend and releases its timer", async () => {
  vi.useFakeTimers();
  upstream.mockImplementationOnce(req => new Promise((_, reject) => {
    req.signal.addEventListener("abort", () => { reject(new Error("aborted")); }, { once: true });
  }));
  const response = createOmniChatHandler({ backendUrl })(request());
  await vi.advanceTimersByTimeAsync(30_000);
  expect((await response).status).toBe(504);
  expect(vi.getTimerCount()).toBe(0);
});
