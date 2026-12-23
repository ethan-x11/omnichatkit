import { validateAgentToRenderer, validateRendererToAgent } from "../a2ui/schemas/generated/validators";
import type { JsonValue } from "../core/state/types";
import type { NormalizedStreamEvent } from "../core/stream/frames";
import { scheduleRetry } from "../core/stream/scheduler";
import type { A2UIAgentToRendererMessage, TransportAdapter, TransportSignal } from "../core/transport";
import { parseJSON, readJSON, readSSE } from "./sse";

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

export interface AGUIAdapterOptions {
  url: string;
  /** POST { envelope, metadata } here for non-turn A2UI requests. Defaults to url. */
  envelopeUrl?: string;
  headers?: Readonly<Record<string, string>>;
  fetch?: Fetch;
  /** Maximum wait for headers or the next chunk, in milliseconds. */
  timeoutMs?: number;
  maxFrameBytes?: number;
}

export interface AGUIAdapter extends TransportAdapter {
  readonly protocol: "ag-ui";
  sendProtocolEnvelope: NonNullable<TransportAdapter["sendProtocolEnvelope"]>;
}

function required(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid AG-UI field");
  return value;
}

function agentMessages(value: unknown): A2UIAgentToRendererMessage[] {
  const messages: unknown[] = Array.isArray(value) ? value : [value];
  if (!messages.every(message => validateAgentToRenderer(message))) throw new Error("Invalid agent A2UI message");
  return messages as A2UIAgentToRendererMessage[];
}

function normalize(value: unknown, name: string): NormalizedStreamEvent[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid AG-UI event");
  const frame = value as Record<string, JsonValue>;
  const type = required(frame.type ?? name);
  switch (type) {
    case "RUN_STARTED": return [{ type: "run-started" }];
    case "RUN_FINISHED": return [{ type: "run-finished" }];
    case "RUN_ERROR": return [{ type: "error", payload: {
      code: required(frame.code ?? "RUN_ERROR"), message: required(frame.message),
    } }];
    case "TEXT_MESSAGE_CONTENT":
      if (typeof frame.delta !== "string") throw new Error("Invalid AG-UI text delta");
      return [{ type: "text-delta", partId: required(frame.messageId), delta: frame.delta }];
    case "TOOL_CALL_START": return [{ type: "tool-call", payload: {
      type: "start", toolCallId: required(frame.toolCallId), toolName: required(frame.toolCallName),
      ...(frame.parentMessageId != null && { parentMessageId: required(frame.parentMessageId) }),
    } }];
    case "TOOL_CALL_ARGS":
      if (typeof frame.delta !== "string") throw new Error("Invalid AG-UI tool delta");
      return [{ type: "tool-call", payload: {
        type: "input-delta", toolCallId: required(frame.toolCallId), delta: frame.delta,
      } }];
    case "TOOL_CALL_END": return [{ type: "tool-call", payload: {
      type: "input-end", toolCallId: required(frame.toolCallId),
    } }];
    case "STATE_DELTA":
      if (!Array.isArray(frame.delta)) throw new Error("Invalid AG-UI state delta");
      return [{ type: "state-delta", payload: frame.delta }];
    case "CUSTOM":
      if (required(frame.name).toLowerCase() !== "a2ui") return [];
      return agentMessages(frame.value).map(payload => ({ type: "a2ui", payload }));
    default: return [];
  }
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
async function* post(
  options: AGUIAdapterOptions, payload: unknown, signal: TransportSignal | undefined, stream: boolean,
): AsyncGenerator<Uint8Array> {
  const controller = new host.AbortController();
  const abort = () => { controller.abort(); };
  const { timeoutMs = 30000 } = options;

  async function wait<T>(operation: () => Promise<T>): Promise<T> {
    const local = controller.signal;
    if (local.aborted) throw new Error("AG-UI request aborted");
    let cancel: () => void;
    const interrupted = new Promise<never>((_resolve, reject) => {
      const onAbort = () => { reject(new Error("AG-UI request aborted")); };
      local.addEventListener("abort", onAbort);
      const clear = scheduleRetry(() => {
        reject(new Error("AG-UI request timeout"));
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
    const url = stream ? options.url : options.envelopeUrl ?? options.url;
    const init = {
      method: "POST", redirect: "error", body: JSON.stringify(payload), signal: controller.signal,
      headers: { ...options.headers, "Content-Type": "application/json", Accept: stream ? "text/event-stream" : "application/json" },
    } as const;
    const response = await wait(() => options.fetch ? options.fetch(url, init) : host.fetch(url, init));
    if (response.status < 200 || response.status >= 300) {
      throw new Error("AG-UI request failed (HTTP " + String(response.status) + ")");
    }
    if (!stream && response.status === 204) return;
    if (stream && response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "text/event-stream") {
      throw new Error("Expected text/event-stream from AG-UI");
    }
    if (!response.body) throw new Error("Missing AG-UI response body");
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

export function createAGUIAdapter(options: AGUIAdapterOptions): AGUIAdapter {
  const { maxFrameBytes = 1024 * 1024, timeoutMs = 30000 } = options;
  required(options.url);
  if (options.envelopeUrl !== undefined) required(options.envelopeUrl);
  if (!Number.isSafeInteger(maxFrameBytes) || maxFrameBytes < 1 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) {
    throw new RangeError("Invalid AG-UI limits");
  }
  return {
    protocol: "ag-ui",
    async *send({ threadId, runId, messages, state, tools = [], context = [], forwardedProps = {}, signal }) {
      const payload = { threadId: required(threadId), runId: required(runId), messages, state, tools, context, forwardedProps };
      for await (const { data, event } of readSSE(post(options, payload, signal, true), maxFrameBytes)) {
        for (const item of normalize(parseJSON(data), event)) {
          yield item;
          if (item.type === "run-finished" || item.type === "error") return;
          if (signal?.aborted) throw new Error("AG-UI request aborted");
        }
      }
      throw new Error("AG-UI stream ended before RUN_FINISHED");
    },
    async sendProtocolEnvelope(envelope, metadata, signal) {
      if (!validateRendererToAgent(envelope)) throw new Error("Invalid renderer A2UI message");
      const result = await readJSON(post(options, { envelope, metadata }, signal, false), maxFrameBytes);
      if (result !== undefined) return agentMessages(result);
    },
  };
}
