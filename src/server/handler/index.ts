import type { MiddlewareHandler } from "hono";
import { Hono } from "hono/tiny";
import { HTTPException } from "hono/http-exception";
import { jwt } from "hono/jwt";
import { timingSafeEqual } from "hono/utils/buffer";
import type { SignatureAlgorithm } from "hono/utils/jwt/jwa";
import { signedIdentity, stripIdentity, type Authenticate, type ServerRequestContext } from "../middleware/identity";
import { originPolicy, type OmniChatCorsOptions } from "../middleware/origin";
import { payloadGuard } from "../middleware/payload";
import type { MacroExpander } from "../macros";
import { forward, parseBackend, type ResolveUpstream } from "./upstream";

type Credential = string | ((value: string) => boolean | Promise<boolean>);
type Identity = { id?: string; name?: string };

export type RateLimitContext = ServerRequestContext;

export interface RateLimitDecision {
  allowed: boolean;
  /** Rounded up to whole seconds on denial. Defaults to one second. */
  retryAfterSeconds?: number;
}

export interface OmniChatServerOptions {
  /** Absolute HTTP(S) URL, optionally including a path prefix. Omission disables forwarding. */
  backendUrl?: string;
  /** Literal mount path stripped from incoming URLs. Defaults to /api. */
  basePath?: string;
  /** Defaults to same-origin browser requests. Requests without Origin still undergo authentication. */
  cors?: OmniChatCorsOptions;
  /** Authenticate the sanitized request using its headers. Return null to deny. Supersedes identifyUser. */
  authenticate?: Authenticate;
  /**
   * Dedicated random server-side secret of at least 32 bytes, required with authenticate.
   * The backend must verify the HS256 JWT in X-Identity-Signature, including its 60-second
   * expiry and the backend origin as audience. Use its userId, tenantId and roles claims
   * as authoritative. X-User-Id, X-Tenant-Id and comma-separated X-User-Roles mirror them.
   */
  identitySigningKey?: string;
  /** Runs after authentication and before any payload is read. */
  rateLimit?: (context: RateLimitContext) => RateLimitDecision | Promise<RateLimitDecision>;
  /** Maximum request body in bytes. Defaults to 2 MiB. Compressed bodies are rejected. */
  maxBodyBytes?: number;
  /** Exact model or modelId values permitted in queries, JSON bodies and AG-UI forwardedProps.
   * When configured, non-JSON bodies are rejected. Omit to allow any model. */
  allowedModels?: readonly string[];
  /**
   * Supply server-only credentials after validation. The destination stays fixed to backendUrl.
   * Return fresh headers from a server secret store, never from the client request.
   * The trusted backend must not echo secrets in its payload.
   * @example resolveUpstream: () => ({ headers: { Authorization: `Bearer ${serverToken}` } })
   */
  resolveUpstream?: ResolveUpstream;
  /** Return the session's expander for A2UI requests, or undefined for transparent pass-through. */
  macroExpander?: (context: ServerRequestContext) => MacroExpander | undefined;
  /** Legacy identity hook. Only server-supplied identity is forwarded. */
  identifyUser?: (request: Request) => Identity | Promise<Identity>;
  security?: {
    apiKey?: Credential;
    bearerToken?: Credential;
    jwt?: { secret: string; alg: SignatureAlgorithm };
    customMiddleware?: MiddlewareHandler | MiddlewareHandler[];
  };
}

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
 * For example, mounting at /api with backendUrl https://example.com/v1 forwards
 * /api/chat?stream=true to https://example.com/v1/chat?stream=true.
 * Mount this handler for OPTIONS as well as the enabled methods for browser preflights.
 */
export function createOmniChatHandler(options: OmniChatServerOptions = {}): (request: Request) => Promise<Response> {
  const { backendUrl, identifyUser, rateLimit, resolveUpstream, macroExpander, security = {} } = options;
  const basePath = options.basePath ?? "/api";
  const base = basePath.replace(/\/$/, "");
  if (basePath !== "/" && (!base.startsWith("/") || base.slice(1).split("/").some(part =>
    !/^[\w.-]+$/.test(part) || part === "." || part === ".."))) {
    throw new TypeError("Expected a literal absolute basePath");
  }
  const backend = backendUrl === undefined ? undefined : parseBackend(backendUrl);
  const authenticate = options.authenticate && signedIdentity(options.authenticate, options.identitySigningKey);
  const validate = payloadGuard(options.maxBodyBytes, options.allowedModels);
  // Route and strip the same encoded pathname. Never decode a separator into a new path segment.
  const app = new Hono({ getPath: request => new URL(request.url).pathname }).basePath(base || "/");
  app.onError(error => error instanceof HTTPException ? error.getResponse() :
    Response.json({ error: "Request failed" }, { status: 500 }));
  app.use("/*", originPolicy(options.cors));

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
    let identity: ServerRequestContext["identity"];
    const headers = new Headers();
    if (authenticate) {
      const signed = await authenticate(request, backend.origin);
      if (!signed) return context.json({ error: "Unauthorized" }, 401);
      identity = signed.identity;
      for (const [key, value] of Object.entries(signed.headers)) headers.set(key, value);
    } else {
      const legacy = await identifyUser?.(request);
      if (legacy?.id) {
        identity = { userId: legacy.id };
        headers.set("x-user-id", legacy.id);
      }
      if (legacy?.name) headers.set("x-user-name", legacy.name);
    }
    if (rateLimit) {
      const { allowed, retryAfterSeconds = 1 } = await rateLimit({ request, identity });
      if (!allowed || typeof allowed !== "boolean") {
        const seconds = Math.ceil(retryAfterSeconds);
        context.header("Retry-After", String(Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 1));
        return context.json({ error: "Too many requests" }, 429);
      }
    }
    const body = await validate(request);
    if (body instanceof Response) return body;
    const session = { request, identity };
    return forward(session, backend, base, headers, body, resolveUpstream, macroExpander?.(session));
  });
  return async request => app.fetch(stripIdentity(request));
}

/** @deprecated Use createOmniChatHandler instead. */
export function serveOmniChat(options?: OmniChatServerOptions) {
  const handler = createOmniChatHandler(options);
  return { GET: handler, POST: handler, PATCH: handler, PUT: handler, DELETE: handler };
}
