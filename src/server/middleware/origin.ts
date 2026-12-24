import type { MiddlewareHandler } from "hono";

export interface OmniChatCorsOptions {
  /** Exact serialized HTTP(S) origins, e.g. https://chat.example. Use "*" only without credentials. */
  origins: readonly string[];
  credentials?: boolean;
}

export const protocolHeaders = [
  "accept", "content-type", "content-encoding", "if-match", "if-none-match", "idempotency-key", "last-event-id",
  // A2A 1.0 and MCP servers reject a turn when these do not match its body.
  "a2a-version", "x-a2a-extensions", "mcp-protocol-version", "mcp-method", "mcp-name",
];
const allowedHeaders = [...protocolHeaders, "authorization", "x-api-key"];
const methods = ["GET", "POST", "PATCH", "PUT", "DELETE"];

function validOrigin(value: string) {
  return /^https?:\/\//.test(value) && !value.includes("*") && URL.parse(value)?.origin === value;
}

export function originPolicy(cors?: OmniChatCorsOptions): MiddlewareHandler {
  const origins = new Set(cors?.origins);
  const wildcard = origins.has("*");
  const credentials = cors?.credentials;
  if (wildcard && credentials) throw new TypeError("Wildcard CORS cannot allow credentials");
  for (const origin of origins) {
    if (origin !== "*" && !validOrigin(origin)) throw new TypeError("Invalid CORS origin");
  }

  return async (context, next) => {
    const { headers, method, url } = context.req.raw;
    const origin = headers.get("origin");
    const preflight = method === "OPTIONS" && origin !== null;
    const vary = preflight ? "Origin, Access-Control-Request-Method, Access-Control-Request-Headers" : "Origin";
    if (origin !== null && (!validOrigin(origin) ||
      !(cors ? wildcard || origins.has(origin) : origin === new URL(url).origin))) {
      return new Response(null, { status: 403, headers: { Vary: vary } });
    }

    if (preflight) {
      const requested = headers.get("access-control-request-headers");
      if (!methods.includes(headers.get("access-control-request-method") ?? "") ||
        requested?.split(",").some(key => !allowedHeaders.includes(key.trim().toLowerCase()))) {
        return new Response(null, { status: 403, headers: { Vary: vary } });
      }
      context.res = new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Methods": methods.join(", "),
        "Access-Control-Allow-Headers": allowedHeaders.join(", "),
      } });
    } else {
      if (!methods.includes(method)) return new Response(null, { status: 405, headers: { Allow: methods.join(", ") } });
      await next();
      // Fetch response headers may be immutable. Only the proxy determines browser access.
      context.res = new Response(context.res.body, context.res);
      for (const key of [...context.res.headers.keys()]) {
        if (key.startsWith("access-control-")) context.res.headers.delete(key);
      }
    }

    const response = context.res.headers;
    response.append("Vary", vary);
    if (origin) {
      response.set("Access-Control-Allow-Origin", wildcard ? "*" : origin);
      if (credentials) response.set("Access-Control-Allow-Credentials", "true");
      if (!preflight) response.set("Access-Control-Expose-Headers", "ETag, Retry-After");
    }
  };
}
