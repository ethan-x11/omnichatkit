import { identityHeaders, type ServerRequestContext } from "../middleware/identity";
import { protocolHeaders } from "../middleware/origin";
import { relay } from "../proxy/relay";
import type { MacroExpander } from "../macros";

export interface UpstreamContext extends ServerRequestContext {
  /** Final backend URL, including the client-controlled path suffix and query. */
  readonly url: string;
}

type Credentials = { headers: HeadersInit };
export type ResolveUpstream = (context: UpstreamContext) => Credentials | Promise<Credentials>;

const reserved = new Set([...identityHeaders, ...protocolHeaders, "host", "connection", "content-length", "transfer-encoding"]);

export function parseBackend(value: string) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError("Expected an HTTP(S) backendUrl without credentials, query or fragment");
  }
  return url;
}

export async function forward(
  context: ServerRequestContext, backend: URL, base: string, headers: Headers, body: BodyInit | null,
  resolve?: ResolveUpstream, macros?: MacroExpander,
) {
  const { request } = context;
  const incoming = new URL(request.url);
  const target = new URL(backend);
  // Assign the pathname rather than resolving a client-controlled URL against the backend.
  target.pathname = backend.pathname.replace(/\/$/, "") + (incoming.pathname.slice(base.length) || "/");
  target.search = incoming.search;
  for (const key of protocolHeaders) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }

  const secretNames: string[] = [];
  if (resolve && !request.signal.aborted) {
    try {
      const result = await resolve({ ...context, url: target.href });
      const supplied: unknown = result.headers;
      if (typeof supplied !== "object" || supplied === null) throw new TypeError("Missing upstream headers");
      for (const [name, value] of new Headers(result.headers)) {
        if (reserved.has(name) || !value) throw new TypeError("Invalid upstream header");
        secretNames.push(name);
        headers.set(name, value);
      }
    } catch {
      return Response.json({ error: "Upstream configuration failed" }, { status: 500 });
    }
  }
  return relay(request, target, headers, body, secretNames, macros);
}
