import type { MessagePart } from "../state/types";
import type { NormalizedStreamEvent, TextDelta } from "../stream/frames";

type ReasoningPart = Extract<MessagePart, { type: "reasoning" }>;

export type ReasoningStreamEvent =
  | Exclude<NormalizedStreamEvent, { type: "reasoning-delta" }>
  | ReasoningPart;

export interface ReasoningExtractorOptions {
  /** Upsert reasoning snapshots by ID. Visible text remains incremental. */
  onEvent(event: ReasoningStreamEvent): void;
  delimiters?: { open: string; close: string };
  now?: () => number;
}

interface PendingPrefix {
  text: string;
  partId: string;
  at: number;
}

/** Keep only the longest suffix that could complete the next literal delimiter. */
function prefixStart(input: string, offset: number, delimiter: string): number {
  for (let i = Math.max(offset, input.length - delimiter.length + 1); i < input.length; i++) {
    if (delimiter.startsWith(input.slice(i))) return i;
  }
  return input.length;
}

/** One extractor per response, downstream of StreamFrameRouter. Call finish after draining the router. */
export class ReasoningExtractor {
  private readonly open: string;
  private readonly close: string;
  private readonly now: () => number;
  private inline = false;
  private pending: PendingPrefix | undefined;
  private current: ReasoningPart | undefined;
  private sequence = 0;
  private closed = false;

  constructor(private readonly options: ReasoningExtractorOptions) {
    const { open, close } = options.delimiters ?? { open: "<think>", close: "</think>" };
    if (!open || !close || open === close) throw new Error("Expected distinct, non-empty reasoning delimiters");
    this.open = open;
    this.close = close;
    this.now = options.now ?? Date.now;
  }

  /** Return whether the router should count this update as visible content. */
  push(event: NormalizedStreamEvent): boolean {
    if (this.closed) throw new Error("Reasoning extractor is closed");
    const time = this.now();
    if (event.type === "text-delta") {
      if (!event.delta) return false;
      if (!this.inline) this.complete(time);
      return this.parse(event, time);
    }
    if (event.type === "reasoning-delta") {
      if (!event.delta) return false;
      this.append(event.delta, time);
      return false;
    }
    if (event.type === "run-finished" || event.type === "error") {
      this.finish();
    } else if (!this.inline) {
      // An interleaved event does not end the text part or invalidate its prefix.
      this.complete(time);
    }
    this.options.onEvent(event);
    return event.type === "a2ui";
  }

  private parse(event: TextDelta, time: number): boolean {
    let visible = false;
    if (this.pending && this.pending.partId !== event.partId) visible = this.flushPrefix();
    const pending = this.pending;
    this.pending = undefined;
    const input = (pending?.text ?? "") + event.delta;
    let offset = 0;
    while (offset < input.length) {
      const delimiter = this.inline ? this.close : this.open;
      const match = input.indexOf(delimiter, offset);
      const end = match < 0 ? prefixStart(input, offset, delimiter) : match;
      if (end > offset) {
        const delta = input.slice(offset, end);
        if (this.inline) {
          this.append(delta, offset === 0 && pending ? pending.at : time);
        } else {
          this.options.onEvent(delta === event.delta ? event : { type: "text-delta", partId: event.partId, delta });
          visible = true;
        }
      }
      if (match < 0) {
        if (end < input.length) {
          this.pending = { text: input.slice(end), partId: event.partId, at: end === 0 && pending ? pending.at : time };
        }
        break;
      }
      if (this.inline) this.complete(time);
      this.inline = !this.inline;
      offset = match + delimiter.length;
    }
    return visible;
  }

  private append(delta: string, time: number) {
    this.current = this.current
      ? { ...this.current, text: this.current.text + delta }
      : {
          type: "reasoning", id: `reasoning-${String(++this.sequence)}`, text: delta,
          status: "thinking", startedAtMs: time, durationMs: null,
        };
    this.options.onEvent(this.current);
  }

  private complete(time: number) {
    const part = this.current;
    if (!part) return;
    this.current = undefined;
    this.options.onEvent({ ...part, status: "complete", durationMs: Math.max(0, time - part.startedAtMs) });
  }

  /** An unmatched prefix is literal content in the channel where it arrived. */
  private flushPrefix(): boolean {
    const prefix = this.pending;
    if (!prefix) return false;
    this.pending = undefined;
    if (this.inline) {
      this.append(prefix.text, prefix.at);
      return false;
    }
    this.options.onEvent({ type: "text-delta", partId: prefix.partId, delta: prefix.text });
    return true;
  }

  finish(): void {
    if (this.closed) return;
    this.closed = true;
    this.flushPrefix();
    this.complete(this.now());
  }
}
