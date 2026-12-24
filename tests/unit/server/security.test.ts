import { verify } from "hono/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createOmniChatHandler, type OmniChatIdentity } from "../../../src/server";

const origin = "https://chat.example:8443";
const backendUrl = "https://agent.example/v1";
const identitySigningKey = "omnichatkit-test-only-signing-key";
const cors = { origins: [origin], credentials: true };
const identity = { userId: "alice", tenantId: "rail", roles: ["agent", "editor"] };
const request = (headers: HeadersInit, method = "GET") =>
  new Request("https://host.example/api/chat", { headers, method });
const upstream = vi.fn<(request: Request) => Promise<Response>>();

beforeEach(() => {
  upstream.mockReset().mockImplementation(() => Promise.resolve(new Response("ok")));
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("invalid origins and credentialed wildcards fail at construction", () => {
  for (const value of ["*", "null", "https://*.example", "https://chat.example/", "ftp://agent.example", "bad"]) {
    expect(() => createOmniChatHandler({ backendUrl, cors: { ...cors, origins: [origin, value] } })).toThrow(/CORS/);
  }
});

test("the default policy accepts same-origin and server traffic only", async () => {
  const handler = createOmniChatHandler({ backendUrl });
  expect((await handler(request({ origin }))).status).toBe(403);
  expect((await handler(request({ origin: "https://host.example" }))).status).toBe(200);
  const server = await handler(request({}));
  expect(server.status).toBe(200);
  expect(server.headers.has("access-control-allow-origin")).toBe(false);
  expect(server.headers.get("vary")).toContain("Origin");
  expect(upstream).toHaveBeenCalledTimes(2);
});

test("wildcard access is limited to valid origins and never implies credentials", async () => {
  const handler = createOmniChatHandler({ backendUrl, cors: { origins: ["*"] } });
  for (const value of ["null", "https://one.example, https://two.example", "https://host.example/path", "*", ""]) {
    expect((await handler(request({ origin: value }))).status).toBe(403);
  }
  const response = await handler(request({ origin }));
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  expect(response.headers.has("access-control-allow-credentials")).toBe(false);
  expect(upstream).toHaveBeenCalledOnce();
});

test("unlisted origins and invalid preflights stop before any authentication or forwarding", async () => {
  const authenticate = vi.fn(() => identity);
  const handler = createOmniChatHandler({ backendUrl, cors, authenticate, identitySigningKey });
  for (const value of ["https://chat.example", "http://chat.example:8443", "https://chat.example.other:8443"]) {
    const response = await handler(request({ origin: value }));
    expect(response.status).toBe(403);
    expect(response.headers.has("access-control-allow-origin")).toBe(false);
  }
  const method = "access-control-request-method";
  for (const headers of [{ origin }, { origin, [method]: "TRACE" },
    { origin, [method]: "POST", "access-control-request-headers": "content-type, X-User-Id" }]) {
    expect((await handler(request(headers, "OPTIONS"))).status).toBe(403);
  }
  expect(authenticate).not.toHaveBeenCalled();
  expect(upstream).not.toHaveBeenCalled();
});

test("credentialed preflight allows protocol headers without running legacy or new hooks", async () => {
  const authenticate = vi.fn(() => null);
  const handler = createOmniChatHandler({ backendUrl, cors, security: { apiKey: "required" }, authenticate, identitySigningKey });
  const response = await handler(request({ origin, "access-control-request-method": "PATCH",
    "access-control-request-headers": "Authorization, x-Api-Key, If-Match, Content-Type" }, "OPTIONS"));
  expect(response.status).toBe(204);
  expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  expect(response.headers.get("access-control-allow-methods")).toContain("PATCH");
  expect(response.headers.get("access-control-allow-headers")).toContain("if-match");
  expect(response.headers.get("vary")).toContain("Access-Control-Request-Headers");
  expect(authenticate).not.toHaveBeenCalled();
  expect(upstream).not.toHaveBeenCalled();
});

test("the proxy overrides upstream CORS without losing stream, status, ETag or Vary", async () => {
  const handler = createOmniChatHandler({ backendUrl, cors });
  const result = new Response("event", { status: 202, headers: {
    "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Expose-Headers": "*",
    Vary: "Accept", ETag: "updated",
  } });
  upstream.mockResolvedValueOnce(result);
  const response = await handler(request({ origin }));
  expect(response.status).toBe(202);
  expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  expect(response.headers.has("access-control-allow-headers")).toBe(false);
  expect(response.headers.get("access-control-expose-headers")).toBe("ETag, Retry-After");
  expect(response.headers.get("vary")).toBe("Accept, Origin");
  expect(response.headers.get("etag")).toBe("updated");
  expect(await response.text()).toBe("event");
});

test("authentication needs a dedicated signing key", () => {
  const options = { backendUrl, authenticate: () => identity };
  expect(() => createOmniChatHandler(options)).toThrow(/identitySigningKey/);
  expect(() => createOmniChatHandler({ ...options, identitySigningKey: "short" })).toThrow(/identitySigningKey/);
});

test("authentication failures never forward the request or expose private errors", async () => {
  const handler = createOmniChatHandler({ backendUrl, cors, identitySigningKey,
    authenticate() { throw new Error("private authentication detail"); } });
  const response = await handler(request({ origin }));
  expect(response.status).toBe(500);
  expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  expect(await response.text()).not.toContain("private");
  expect(upstream).not.toHaveBeenCalled();
});

test("invalid identities deny access without falling back to legacy identity", async () => {
  const identifyUser = vi.fn(() => ({ id: "legacy" }));
  for (const result of [null, { ...identity, userId: "" }, { ...identity, tenantId: "bad\nvalue" },
    { ...identity, roles: ["user,admin"] }, { ...identity, roles: "admin" }]) {
    const handler = createOmniChatHandler({ backendUrl, cors, identitySigningKey, identifyUser,
      authenticate: () => result as OmniChatIdentity | null });
    const response = await handler(request({ origin }));
    expect(response.status).toBe(401);
    expect(response.headers.get("access-control-allow-origin")).toBe(origin);
  }
  expect(identifyUser).not.toHaveBeenCalled();
  expect(upstream).not.toHaveBeenCalled();
});

test("client identity is removed before hooks and the server signs each tenant separately", async () => {
  vi.useFakeTimers();
  const spoofed = ["x-user-id", "x-tenant-id", "x-user-name", "x-user-roles", "x-roles", "x-identity-signature"];
  const seen: Request[] = [];
  const handler = createOmniChatHandler({ backendUrl, cors, identitySigningKey,
    security: { customMiddleware: async (context, next) => { seen.push(context.req.raw); await next(); } },
    authenticate(req) {
      seen.push(req);
      return Promise.resolve(req.headers.get("authorization") === "Bearer a" ? identity :
        { userId: "bob", tenantId: "bus", roles: [] });
    },
  });
  const responses = await Promise.all(["a", "b"].map(token => handler(request({
    origin, authorization: "Bearer " + token, ...Object.fromEntries(spoofed.map(name => [name, "spoof"])),
  }))));
  expect(responses.map(res => res.status)).toEqual([200, 200]);
  expect(seen).toHaveLength(4);
  for (const req of seen) expect(spoofed.some(name => req.headers.has(name))).toBe(false);
  expect(upstream).toHaveBeenCalledTimes(2);
  const tenants: string[] = [];
  for (const [req] of upstream.mock.calls) {
    const headers = req.headers;
    const expected = headers.get("x-tenant-id") === "bus" ? { userId: "bob", tenantId: "bus", roles: [] } : identity;
    tenants.push(expected.tenantId);
    expect(headers.get("x-tenant-id")).toBe(expected.tenantId);
    expect(headers.has("authorization")).toBe(false);
    expect(headers.has("x-user-name")).toBe(false);
    expect(headers.get("x-user-id")).toBe(expected.userId);
    expect(headers.get("x-user-roles")).toBe(expected.roles.join(","));
    const iat = Math.floor(Date.now() / 1000);
    const claims = await verify(headers.get("x-identity-signature") ?? "", identitySigningKey,
      { alg: "HS256", aud: "https://agent.example" });
    expect(claims).toEqual({ ...expected, aud: "https://agent.example", iat, exp: iat + 60 });
  }
  expect(tenants.sort()).toEqual(["bus", "rail"]);
});
