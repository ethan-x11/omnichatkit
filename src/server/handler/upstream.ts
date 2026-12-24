export function parseBackend(value: string) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError("Expected an HTTP(S) backendUrl without credentials, query or fragment");
  }
  return url;
}

const forwarded = [
  "accept", "content-type", "content-encoding", "if-match", "if-none-match", "idempotency-key", "last-event-id",
];

export async function forward(request: Request, backend: URL, base: string, identity?: { id?: string; name?: string }) {
  const incoming = new URL(request.url);
  const target = new URL(backend);
  // Assign the pathname rather than resolving a client-controlled URL against the backend.
  target.pathname = backend.pathname.replace(/\/$/, "") + (incoming.pathname.slice(base.length) || "/");
  target.search = incoming.search;
  const headers = new Headers();
  for (const key of forwarded) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  if (identity?.id) headers.set("x-user-id", identity.id);
  if (identity?.name) headers.set("x-user-name", identity.name);

  const timeout = new AbortController();
  const timer = setTimeout(() => { timeout.abort(); }, 30_000);
  try {
    const init: RequestInit & { duplex: "half" } = {
      method: request.method, headers, body: request.body, duplex: "half", redirect: "manual",
      signal: AbortSignal.any([request.signal, timeout.signal]),
    };
    return await fetch(new Request(target, init));
  } catch {
    const expired = timeout.signal.aborted;
    return Response.json({ error: expired ? "Backend timeout" : "Backend unavailable" }, { status: expired ? 504 : 502 });
  } finally {
    // Only bound the wait for headers. A streamed response may run much longer.
    clearTimeout(timer);
  }
}
