import type { OmniChatError, OmniChatState } from "../state/types";
import type { OmniChatAction } from "../store/reducer";
import type { TelemetrySink } from "../telemetry/sink";
import { ReasoningExtractor, type ReasoningStreamEvent } from "../reasoning/extractor";
import type { NormalizedStreamEvent } from "./frames";
import { StreamFrameRouter } from "./router";
import { scheduleRetry } from "./scheduler";

// Use the host's native signal type without requiring DOM or Node ambient declarations.
type Signal = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : { readonly aborted: boolean };
const host = globalThis as unknown as { AbortController: new () => { signal: Signal; abort(): void } };

export interface StreamRequest {
  signal: Signal;
  /** Null on the first request. Resume strictly after this cursor on subsequent attempts. */
  cursor: string | null;
}

/** Adapters may signal a transient interruption only with a safe resume point. */
export class ResumableStreamError extends Error {
  constructor(readonly cursor: string) {
    super("Stream interrupted");
  }
}

export interface StreamOptions {
  messageId: string;
  open(request: StreamRequest): AsyncIterable<NormalizedStreamEvent>;
  /** Forward protocol events such as tool calls and A2UI to their handlers. */
  onEvent?(event: ReasoningStreamEvent): void;
  maxFrameBytes?: number;
  random?: () => number;
}

type Outcome = "complete" | "stopped" | "error";

export interface StreamHandle {
  done: Promise<Outcome>;
  /** Safe to use directly as an unmount cleanup callback. */
  stop(): void;
}

interface StreamHost {
  getState(): OmniChatState;
  dispatch(action: OmniChatAction): void;
  telemetry: TelemetrySink;
}

const delays = [500, 1000, 2000];

/** All attempts share a single router and parser so buffered delimiters survive a disconnect. */
export function createStreamRun(store: StreamHost, options: StreamOptions, abortControllerId: string) {
  const { messageId, random = Math.random } = options;
  let closed = false;
  let deliveryFailed = false;
  const isClosed = () => closed;
  let retries = 0;
  let cancelRetry: (() => void) | undefined;
  let release: (() => void) | undefined;
  let settle: (outcome: Outcome) => void;
  const done = new Promise<Outcome>(resolve => { settle = resolve; });

  const parser = new ReasoningExtractor({ onEvent(event) {
    if (event.type === "text-delta") {
      const { partId, delta } = event;
      const part = store.getState().messagesById[messageId]?.parts.find(item => item.id === partId);
      if (part?.type === "text" && part.isStreaming) {
        store.dispatch({ type: "stream/text", abortControllerId, partId, delta });
      } else {
        const previous = part?.type === "text" ? part.text : "";
        store.dispatch({ type: "part/upsert", messageId,
          part: { type: "text", id: partId, text: previous + delta, isStreaming: true } });
      }
    } else if (event.type === "reasoning") {
      store.dispatch({ type: "part/upsert", messageId, part: event });
    } else {
      options.onEvent?.(event);
    }
  } });
  const router = new StreamFrameRouter({
    telemetry: store.telemetry,
    ...(options.maxFrameBytes !== undefined && { maxFrameBytes: options.maxFrameBytes }),
    onEvent(event) {
      try {
        return parser.push(event);
      } catch {
        // Delivery may be running on a scheduled paint, outside the iterator's try block.
        deliveryFailed = true;
        finish("error");
        return false;
      }
    },
  });

  function finish(outcome: Outcome, error?: OmniChatError) {
    if (closed) return;
    closed = true;
    cancelRetry?.();
    release?.();
    try {
      router.finish();
      parser.finish();
    } catch {
      deliveryFailed = true;
    }
    if (deliveryFailed) outcome = "error";
    store.dispatch({
      type: "stream/finish", abortControllerId,
      ...(outcome === "error" && { error: error ?? {
        code: "STREAM_INTERRUPTED", message: "The response was interrupted.", recoverable: true,
      } }),
    });
    settle(outcome);
  }

  function interrupted(error: unknown) {
    const base = delays[retries];
    if (!(error instanceof ResumableStreamError) || !error.cursor.trim() || base === undefined) {
      finish("error");
      return;
    }
    router.flush();
    if (closed) return;
    retries++;
    // Uniform jitter within 20% of the nominal delay.
    const delay = Math.round(base * (0.8 + 0.4 * random()));
    cancelRetry = scheduleRetry(() => {
      cancelRetry = undefined;
      void connect(error.cursor);
    }, delay);
    store.dispatch({ type: "stream/status", abortControllerId, status: "reconnecting" });
  }

  async function closeIterator(iterator: AsyncIterator<NormalizedStreamEvent> | undefined) {
    try {
      await iterator?.return?.();
    } catch {
      store.telemetry.recordMetric("chat.stream.cleanup_error", 1);
    }
  }

  async function connect(cursor: string | null) {
    if (isClosed()) return;
    const controller = new host.AbortController();
    let iterator: AsyncIterator<NormalizedStreamEvent> | undefined;
    release = () => {
      release = undefined;
      controller.abort();
      void closeIterator(iterator);
    };
    try {
      iterator = options.open({ signal: controller.signal, cursor })[Symbol.asyncIterator]();
      while (!isClosed()) {
        const item = await iterator.next();
        if (controller.signal.aborted) return;
        if (item.done) {
          iterator = undefined;
          finish("complete");
          return;
        }
        if (store.getState().stream.status !== "streaming") {
          store.dispatch({ type: "stream/status", abortControllerId, status: "streaming" });
        }
        if (isClosed()) return;
        router.push(item.value);
        if (item.value.type === "error" || item.value.type === "run-finished") {
          finish(item.value.type === "error" ? "error" : "complete");
          return;
        }
      }
    } catch (error) {
      if (isClosed()) return;
      release();
      interrupted(error);
    }
  }

  const handle: StreamHandle = { done, stop: () => { finish("stopped"); } };
  return {
    handle,
    start: () => { void connect(null); },
    finish: (error?: OmniChatError) => { finish(error ? "error" : "complete", error); },
  };
}
