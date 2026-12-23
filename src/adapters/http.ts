import { scheduleRetry } from "../core/stream/scheduler";
import type { TransportSignal } from "../core/transport";

interface Reader {
  read(): Promise<{ done: true } | { done: false; value: Uint8Array }>;
  cancel(): Promise<void>;
  releaseLock(): void;
}

type Fetch = (url: string, init: {
  method: "POST"; body: string; headers: Record<string, string>; signal: TransportSignal; redirect: "error";
}) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  body: { getReader(): Reader } | null;
}>;

const host = globalThis as unknown as {
  fetch: Fetch;
  AbortController: new () => { signal: TransportSignal; abort(): void };
};

export interface HttpOptions {
  url: string;
  headers?: Readonly<Record<string, string>>;
  fetch?: Fetch;
  /** Maximum wait for headers or the next chunk, in milliseconds. */
  timeoutMs?: number;
  maxFrameBytes?: number;
}

export function frameLimit({ maxFrameBytes = 1024 * 1024, timeoutMs = 30000 }: HttpOptions) {
  if (!Number.isSafeInteger(maxFrameBytes) || maxFrameBytes < 1 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) {
    throw new RangeError("Invalid transport limits");
  }
  return maxFrameBytes;
}

async function release(reader: Reader, signal: TransportSignal) {
  try {
    await reader.cancel();
  } catch (error) {
    // Native Fetch rejects cancel() on an already aborted body. Keep the original timeout or abort.
    if (!signal.aborted) throw error;
  } finally {
    reader.releaseLock();
  }
}

/** Per-request controller and deadlines. The consumer controls backpressure between reads. */
export async function* post(
  protocol: "AG-UI" | "A2A", options: HttpOptions, payload: unknown, signal: TransportSignal | undefined, stream: boolean,
): AsyncGenerator<Uint8Array> {
  const controller = new host.AbortController();
  const abort = () => { controller.abort(); };
  const { timeoutMs = 30000 } = options;

  async function wait<T>(operation: () => Promise<T>): Promise<T> {
    const local = controller.signal;
    if (local.aborted) throw new Error(protocol + " request aborted");
    let cancel: () => void;
    const interrupted = new Promise<never>((_resolve, reject) => {
      const onAbort = () => { reject(new Error(protocol + " request aborted")); };
      local.addEventListener("abort", onAbort);
      const clear = scheduleRetry(() => {
        reject(new Error(protocol + " request timeout"));
        abort();
      }, timeoutMs);
      cancel = () => {
        clear();
        local.removeEventListener("abort", onAbort);
      };
    });
    return Promise.race([interrupted, Promise.resolve().then(operation)]).finally(() => { cancel(); });
  }

  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort);
  let reader: Reader | undefined;
  try {
    const { url } = options;
    const init = {
      method: "POST", redirect: "error", body: JSON.stringify(payload), signal: controller.signal,
      headers: { ...options.headers, "Content-Type": "application/json", Accept: stream ? "text/event-stream" : "application/json" },
    } as const;
    const response = await wait(() => options.fetch ? options.fetch(url, init) : host.fetch(url, init));
    if (response.status < 200 || response.status >= 300) {
      throw new Error(protocol + " request failed (HTTP " + String(response.status) + ")");
    }
    if (!stream && response.status === 204) return;
    if (stream && response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "text/event-stream") {
      throw new Error("Expected text/event-stream from " + protocol);
    }
    if (!response.body) throw new Error("Missing " + protocol + " response body");
    const source = response.body.getReader();
    reader = source;
    for (;;) {
      const chunk = await wait(() => source.read());
      if (chunk.done) break;
      yield chunk.value;
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    try {
      if (reader) await release(reader, controller.signal);
    } finally {
      abort();
    }
  }
}
