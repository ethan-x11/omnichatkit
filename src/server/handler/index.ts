import type { MiddlewareHandler } from "hono";
import { Hono } from "hono/tiny";
import { HTTPException } from "hono/http-exception";
import { jwt } from "hono/jwt";
import { timingSafeEqual } from "hono/utils/buffer";
import type { SignatureAlgorithm } from "hono/utils/jwt/jwa";
import { forward, parseBackend } from "./upstream";

type Credential = string | ((value: string) => boolean | Promise<boolean>);
type Identity = { id?: string; name?: string };

export interface OmniChatServerOptions {
  /** Absolute HTTP(S) URL, optionally including a path prefix. Omission disables forwarding. */
  backendUrl?: string;
  /** Literal mount path stripped from incoming URLs. Defaults to /api. */
  basePath?: string;
  /** Legacy identity hook. Only server-supplied identity is forwarded. */
  identifyUser?: (request: Request) => Identity | Promise<Identity>;
  security?: {
    apiKey?: Credential;
    bearerToken?: Credential;
    jwt?: { secret: string; alg: SignatureAlgorithm };
    customMiddleware?: MiddlewareHandler | MiddlewareHandler[];
  };
}

const methods = ["GET", "POST", "PATCH", "PUT", "DELETE"];

function credential(header: string, expected: Credential): MiddlewareHandler {
  if (!expected) throw new TypeError("Missing credential for " + header);
  return async (context, next) => {
    const value = context.req.header(header);
    const token = header === "Authorization" ? value?.match(/^Bearer (\S+)$/i)?.[1] : value;
    if (!token || !(await (typeof expected === "string" ? timingSafeEqual(token, expected) : expected(token)))) {
      return context.json({ error: "Unauthorized" }, 401);
    }
    await next();
  };
}

/**
 * Create a Fetch handler for a fixed backend. Set backendUrl explicitly on the server.
 * For example, mounting at /api with backendUrl https://example.com/v2 forwards
 * /api/chat?stream=true to https://example.com/v2/chat?stream=true.
 */
export function createOmniChatHandler(options: OmniChatServerOptions = {}): (request: Request) => Promise<Response> {
  const { backendUrl, identifyUser, security = {} } = options;
  const basePath = options.basePath ?? "/api";
  const base = basePath.replace(/\/$/, "");
  if (basePath !== "/" && (!base.startsWith("/") || base.slice(1).split("/").some(part =>
    !/^[\w.-]+$/.test(part) || part === "." || part === ".."))) {
    throw new TypeError("Expected a literal absolute basePath");
  }
  const backend = backendUrl === undefined ? undefined : parseBackend(backendUrl);
  // Route and strip the same encoded pathname. Never decode a separator into a new path segment.
  const app = new Hono({ getPath: request => new URL(request.url).pathname }).basePath(base || "/");
  app.onError(error => error instanceof HTTPException ? error.getResponse() :
    Response.json({ error: "Request failed" }, { status: 500 }));
  app.use("/*", async (context, next) => {
    if (!methods.includes(context.req.raw.method)) {
      return new Response(null, { status: 405, headers: { Allow: methods.join(", ") } });
    }
    await next();
  });

  const { apiKey, bearerToken, customMiddleware, jwt: token } = security;
  if (customMiddleware) {
    for (const handler of Array.isArray(customMiddleware) ? customMiddleware : [customMiddleware]) app.use("/*", handler);
  }
  if (apiKey !== undefined) app.use("/*", credential("x-api-key", apiKey));
  if (bearerToken !== undefined) app.use("/*", credential("Authorization", bearerToken));
  if (token) app.use("/*", jwt({ ...token, realm: "omnichatkit" }));

  app.all("/*", async context => {
    if (!backend) return context.json({ error: "No backend configured" }, 503);
    const request = context.req.raw;
    const identity = await identifyUser?.(request);
    return forward(request, backend, base, identity);
  });
  return async request => app.fetch(request);
}

/** @deprecated Use createOmniChatHandler instead. */
export function serveOmniChat(options?: OmniChatServerOptions) {
  const handler = createOmniChatHandler(options);
  return { GET: handler, POST: handler, PATCH: handler, PUT: handler, DELETE: handler };
}
