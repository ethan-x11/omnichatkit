import type { MacroExpander } from "../macros";
import { macroFrames } from "../macros/frames";

export async function relay(
  request: Request, target: URL, headers: Headers, body: BodyInit | null, secretNames: string[], macros?: MacroExpander,
) {
  const { signal, method } = request;
  if (request.signal.aborted) return new Response(null, { status: 499 });

  const upstream = new AbortController();
  let output: TransformStreamDefaultController<Uint8Array> | undefined;
  const abort = () => {
    upstream.abort();
    // An unread chunk can block pipeTo's cancellation while it waits for a pending write.
    output?.error(upstream.signal.reason);
  };
  const detach = () => { signal.removeEventListener("abort", abort); };
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 30_000);
  try {
    const response = await fetch(new Request(target, { method, headers, body, redirect: "manual", signal: upstream.signal }));
    const outgoing = new Headers(response.headers);
    for (const name of secretNames) outgoing.delete(name);
    const { status, statusText } = response;
    const init = { status, statusText, headers: outgoing };
    if (!response.body) {
      detach();
      return new Response(null, init);
    }

    const stream = new TransformStream<Uint8Array, Uint8Array>({
      ...(macros && response.ok && macroFrames(outgoing, macros)),
      start(controller) {
        output = controller;
        if (upstream.signal.aborted) controller.error(upstream.signal.reason);
      },
    });
    // Keep the disconnect listener until EOF. Cancelling the downstream reader also stops inference.
    void response.body.pipeTo(stream.writable).then(detach, () => {
      upstream.abort();
      detach();
    });
    return new Response(stream.readable, init);
  } catch {
    detach();
    if (signal.aborted) return new Response(null, { status: 499 });
    const expired = upstream.signal.aborted;
    return Response.json({ error: expired ? "Backend timeout" : "Backend unavailable" }, { status: expired ? 504 : 502 });
  } finally {
    // Only bound the wait for headers. A streamed response may run much longer.
    clearTimeout(timer);
  }
}
