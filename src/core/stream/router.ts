import { createTelemetry, type TelemetrySink, type TelemetrySpan } from "../telemetry/sink";
import { eventBytes, frameBytes, type NormalizedStreamEvent, type TextDelta } from "./frames";
import { now, scheduleFlush } from "./scheduler";

export interface StreamFrameRouterOptions {
  /** Return false when a downstream parser suppressed the text or A2UI update. */
  onEvent: ((event: NormalizedStreamEvent) => void) | ((event: NormalizedStreamEvent) => boolean);
  maxFrameBytes?: number;
  telemetry?: TelemetrySink;
  /** Send time on the performance.now() clock. Defaults to router construction. */
  startedAtMs?: number;
}

interface Batch {
  event: TextDelta;
  bytes: number;
  tokens: number;
  unschedule(): void;
}

/** One router per send. Only consecutive text deltas for the same part can merge. */
export class StreamFrameRouter {
  private readonly limit: number;
  private readonly telemetry: Required<TelemetrySink>;
  private readonly span: TelemetrySpan;
  private readonly startedAt: number;
  private batch: Batch | undefined;
  private closed = false;
  private visible = false;
  private lastSample: number;
  private tokens = 0;
  private estimated = false;
  private rate: number | undefined;

  constructor(private readonly options: StreamFrameRouterOptions) {
    this.limit = options.maxFrameBytes ?? 1024 * 1024;
    if (!Number.isSafeInteger(this.limit) || this.limit <= 0) throw new RangeError("Invalid maxFrameBytes");
    this.startedAt = options.startedAtMs ?? now();
    if (!Number.isFinite(this.startedAt)) throw new RangeError("Invalid startedAtMs");
    this.lastSample = this.startedAt;
    this.telemetry = createTelemetry(options.telemetry);
    this.span = this.telemetry.startSpan("chat.stream");
  }

  /** Adapters should check raw bytes or lines before decoding and parsing. */
  assertFrameSize(frame: string | Uint8Array): void {
    frameBytes(frame, this.limit);
  }

  async consume(events: AsyncIterable<NormalizedStreamEvent>): Promise<void> {
    try {
      for await (const event of events) {
        if (this.closed || !this.route(event)) break;
      }
    } finally {
      this.finish();
    }
  }

  push(event: NormalizedStreamEvent): void {
    if (this.closed) throw new Error("Stream router is closed");
    this.route(event);
  }

  /** False stops the iterator when a delivery callback closes the run. */
  private route(event: NormalizedStreamEvent): boolean {
    const bytes = eventBytes(event, this.limit);
    if (event.type === "text-delta" && !event.delta) return true;
    const batch = this.batch;
    // Bound queued work even when a synchronous producer keeps the event loop busy.
    if (event.type === "text-delta" && batch && batch.event.partId === event.partId && batch.bytes + bytes <= this.limit) {
      batch.event.delta += event.delta;
      batch.bytes += bytes;
      batch.tokens += event.tokenCount ?? 1;
      if (batch.event.tokenCount !== undefined && event.tokenCount !== undefined) {
        batch.event.tokenCount = batch.tokens;
      } else {
        delete batch.event.tokenCount;
      }
      return true;
    }
    this.flush();
    if (this.closed) return false;
    if (event.type !== "text-delta") {
      const delivered = this.options.onEvent(event);
      if (event.type === "a2ui" && delivered !== false) this.markVisible(now());
      return !this.closed;
    }
    this.batch = {
      event: { ...event }, bytes, tokens: event.tokenCount ?? 1,
      unschedule: scheduleFlush(() => { this.flush(); }),
    };
    return true;
  }

  flush(): void {
    const batch = this.batch;
    if (!batch) return;
    this.batch = undefined;
    batch.unschedule();
    if (this.options.onEvent(batch.event) === false) return;
    const time = now();
    this.markVisible(time);
    this.tokens += batch.tokens;
    this.estimated ||= batch.event.tokenCount === undefined;
    const elapsed = time - this.lastSample;
    if (elapsed <= 0) return;
    const sample = this.tokens * 1000 / elapsed;
    // An exponential moving average dampens irregular transport bursts.
    this.rate = this.rate === undefined ? sample : 0.75 * this.rate + 0.25 * sample;
    this.telemetry.recordMetric("chat.stream.tokens_per_sec", this.rate, { estimated: Number(this.estimated) });
    this.lastSample = time;
    this.tokens = 0;
    this.estimated = false;
  }

  private markVisible(time: number) {
    if (this.visible) return;
    this.visible = true;
    this.telemetry.recordMetric("chat.stream.ttft_ms", Math.max(0, time - this.startedAt));
  }

  /** Deliver pending text before closing, including on upstream failure. */
  finish(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.flush();
    } finally {
      this.span.end();
    }
  }

  /** Discard queued work when the consumer has gone away. */
  cancel(): void {
    this.batch?.unschedule();
    this.batch = undefined;
    this.finish();
  }
}
