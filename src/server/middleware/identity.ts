import { sign } from "hono/utils/jwt/jwt";

/** Nonempty printable ASCII identifiers without spaces or commas. An empty roles list is allowed. */
export interface OmniChatIdentity {
  userId: string;
  tenantId: string;
  roles: readonly string[];
}

export interface ServerRequestContext {
  /** Sanitized request. Inspect headers and URL only. The proxy owns the body. */
  request: Request;
  /** Trusted claims, or just the user ID for legacy identifyUser. */
  identity: OmniChatIdentity | { userId: string; tenantId?: never; roles?: never } | undefined;
}

type Result = OmniChatIdentity | null;
export type Authenticate = (request: Request) => Result | Promise<Result>;

export const identityHeaders = ["x-user-id", "x-user-name", "x-tenant-id", "x-roles", "x-user-roles", "x-identity-signature"];

export function stripIdentity(request: Request) {
  const headers = new Headers(request.headers);
  for (const name of identityHeaders) headers.delete(name);
  try {
    return new Request(request, { headers });
  } catch {
    // Next.js passes a Proxy, which newer Node versions reject as input. Its url also rewrites 127.0.0.1 to
    // localhost, which breaks the same-origin check. Only a clone still has the URL that the browser used.
    const copy = request.clone();
    // An unread copy would block cancellation of the original body. Reading the original reports any failure.
    copy.body?.cancel().catch(() => undefined);
    return new Request(new Request(copy.url, request), { headers });
  }
}

function valid(value: unknown): value is string {
  return typeof value === "string" && /^[!-~]+$/.test(value) && !value.includes(",");
}

export function signedIdentity(authenticate: Authenticate, key?: string) {
  if (typeof key !== "string" || new TextEncoder().encode(key.trim()).length < 32) {
    throw new TypeError("authenticate requires an identitySigningKey of at least 32 bytes");
  }
  return async (request: Request, audience: string) => {
    const identity = await authenticate(request);
    if (!identity) return null;
    const { userId, tenantId } = identity;
    if (!valid(userId) || !valid(tenantId) || !Array.isArray(identity.roles)) return null;
    // Keep the signed claims and their header representation identical across the async signature.
    const roles: unknown[] = Array.from(identity.roles);
    if (!roles.every(valid)) return null;
    const iat = Math.floor(Date.now() / 1000);
    const signature = await sign({ userId, tenantId, roles, aud: audience, iat, exp: iat + 60 }, key, "HS256");
    return {
      identity: { userId, tenantId, roles },
      headers: { "x-user-id": userId, "x-tenant-id": tenantId, "x-user-roles": roles.join(","), "x-identity-signature": signature },
    };
  };
}
