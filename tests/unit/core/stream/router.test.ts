import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  StreamFrameRouter, type NormalizedStreamEvent, type TelemetrySink,
} from "../../../../src/core";

const text = (delta: string, partId = "answer") => ({ type: "text-delta", partId, delta } as const);

function setup() {
  const events: NormalizedStreamEvent[] = [];
  const end = vi.fn();
  const telemetry = {
    startSpan: vi.fn(() => ({ end })), recordMetric: vi.fn<TelemetrySink["recordMetric"]>(),
  };
  const router = new StreamFrameRouter({ telemetry, onEvent(event) { events.push(event); } });
  return { events, router, end, metrics: telemetry.recordMetric };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("Node batches one part for 16 ms from its first delta and drains the tail exactly once", () => {
  const { router, events, end } = setup();
  router.push(text("Hel"));
  vi.advanceTimersByTime(15);
  router.push(text("lo"));
  expect(events).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(events).toEqual([text("Hello")]);
  router.push(text("!"));
  router.finish();
  router.finish();
  vi.runAllTimers();
  expect(events).toEqual([text("Hello"), text("!")]);
  expect(end).toHaveBeenCalledOnce();
  expect(() => { router.push(text("late")); }).toThrow(/closed/);
});

test("RAF wins when available and a 16 ms deadline also handles suspended frames", () => {
  const request = vi.fn<(callback: () => void) => number>().mockReturnValue(0);
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const { router, events } = setup();
  router.push(text("a"));
  router.push(text("b"));
  expect(request).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(8);
  request.mock.calls[0]?.[0]();
  expect(events).toEqual([text("ab")]);
  router.push(text("c"));
  vi.advanceTimersByTime(15);
  expect(events).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(cancel).toHaveBeenCalledWith(0);
  expect(events).toEqual([text("ab"), text("c")]);
  router.push(text("discard"));
  router.cancel();
  request.mock.calls[2]?.[0]();
  vi.runAllTimers();
  expect(events).toHaveLength(2);
  expect(vi.getTimerCount()).toBe(0);
});

test("async adapters preserve boundaries and non-text ordering, including a final partial batch", async () => {
  const { router, events, end } = setup();
  const input: NormalizedStreamEvent[] = [
    { type: "run-started" }, text("a"), text("b", "other"),
    { type: "reasoning-delta", delta: "hidden" }, text("c"),
    { type: "tool-call", payload: { id: "t" } }, { type: "state-delta", payload: [1] },
    { type: "a2ui", payload: { version: "v1.0" } }, text("d"), { type: "run-finished" },
  ];
  async function* source() {
    for (const event of input) yield await Promise.resolve(event);
  }
  await router.consume(source());
  expect(events).toEqual(input);
  expect(end).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

test("adapter errors preserve previously accepted text and close the span", async () => {
  const { router, events, end } = setup();
  async function* source() {
    yield await Promise.resolve(text("partial"));
    throw new Error("offline");
  }
  await expect(router.consume(source())).rejects.toThrow("offline");
  expect(events).toEqual([text("partial")]);
  expect(end).toHaveBeenCalledOnce();
});

test("cancelling during delivery stops the iterator and cannot schedule another part", async () => {
  const events: NormalizedStreamEvent[] = [];
  const router = new StreamFrameRouter({ onEvent(event) {
    events.push(event);
    router.cancel();
  } });
  async function* source() {
    yield await Promise.resolve(text("first"));
    yield text("second", "next");
    throw new Error("Unexpected read after cancellation");
  }
  await router.consume(source());
  expect(events).toEqual([text("first")]);
  expect(vi.getTimerCount()).toBe(0);
});

test("a pending iterator read cannot publish after cancellation", async () => {
  const { router, events } = setup();
  async function* source() {
    yield await Promise.resolve(text("late"));
  }
  const pending = router.consume(source());
  router.cancel();
  await pending;
  expect(events).toEqual([]);
});

test("first visible delivery measures TTFT once and subsequent rates are smoothed", () => {
  const { router, metrics } = setup();
  router.push(text(""));
  router.push({ type: "reasoning-delta", delta: "hidden" });
  vi.advanceTimersByTime(84);
  expect(metrics).not.toHaveBeenCalled();
  router.push({ ...text("One"), tokenCount: 1 });
  router.push({ ...text(" two"), tokenCount: 1 });
  vi.advanceTimersByTime(16);
  expect(metrics.mock.calls).toEqual([
    ["chat.stream.ttft_ms", 100, undefined],
    ["chat.stream.tokens_per_sec", 20, { estimated: 0 }],
  ]);
  vi.advanceTimersByTime(84);
  router.push({ ...text(" three"), tokenCount: 1 });
  vi.advanceTimersByTime(16);
  expect(metrics.mock.calls[2]).toEqual(["chat.stream.tokens_per_sec", 17.5, { estimated: 0 }]);
  router.push(text("!"));
  vi.advanceTimersByTime(16);
  expect(metrics.mock.calls[3]?.[2]).toEqual({ estimated: 1 });
  router.finish();
});

test("A2UI can be first visible content and suppressed deliveries do not start TTFT", () => {
  const recordMetric = vi.fn();
  const router = new StreamFrameRouter({
    onEvent: event => event.type !== "text-delta",
    telemetry: { startSpan: () => ({ end: vi.fn() }), recordMetric },
  });
  router.push(text("filtered"));
  vi.advanceTimersByTime(30);
  expect(recordMetric).not.toHaveBeenCalled();
  router.push({ type: "a2ui", payload: {} });
  router.push({ type: "a2ui", payload: {} });
  router.finish();
  expect(recordMetric.mock.calls).toEqual([["chat.stream.ttft_ms", 30, undefined]]);
});

test("enforces the exact UTF-8 boundary before parsing raw frames or accepting normalized events", () => {
  const { router, events } = setup();
  const limit = 1024 * 1024;
  router.assertFrameSize(new Uint8Array(limit));
  expect(() => { router.assertFrameSize(new Uint8Array(limit + 1)); }).toThrow(/maxFrameBytes/);
  router.assertFrameSize("é".repeat(limit / 2));
  router.assertFrameSize("星".repeat(Math.floor(limit / 3)));
  expect(() => { router.assertFrameSize("é".repeat(limit / 2) + "x"); }).toThrow(/maxFrameBytes/);
  expect(() => { router.push(text("x".repeat(limit + 1))); }).toThrow(/maxFrameBytes/);
  expect(() => { router.push({ type: "reasoning-delta", delta: "x".repeat(limit + 1) }); }).toThrow(/maxFrameBytes/);
  expect(() => { router.push({ type: "a2ui", payload: { data: "x".repeat(limit) } }); }).toThrow(/maxFrameBytes/);
  expect(events).toEqual([]);
  router.finish();
});

test("a small custom limit bounds pending text even during a synchronous burst", () => {
  const delta = "🌱".repeat(16);
  const maxFrameBytes = Buffer.byteLength(JSON.stringify(text(delta)));
  const events: NormalizedStreamEvent[] = [];
  const router = new StreamFrameRouter({ maxFrameBytes, onEvent(event) { events.push(event); } });
  router.push(text(delta));
  expect(() => { router.push(text(delta + "a")); }).toThrow(/maxFrameBytes/);
  router.push(text(delta));
  expect(events).toEqual([text(delta)]);
  router.finish();
  expect(events).toEqual([text(delta), text(delta)]);
});

test("rejects invalid configuration and invalid events without publishing them", () => {
  for (const maxFrameBytes of [0, -1, 1.2, Infinity]) {
    expect(() => new StreamFrameRouter({ maxFrameBytes, onEvent: vi.fn() })).toThrow(/maxFrameBytes/);
  }
  expect(() => new StreamFrameRouter({ startedAtMs: NaN, onEvent: vi.fn() })).toThrow(/startedAtMs/);
  const { router, events } = setup();
  for (const event of [text("x", " "), { ...text("x"), tokenCount: -1 }, { type: "unknown" },
    { type: "reasoning-delta" }, { type: "tool-call" },
    { type: "text-delta", partId: "p", delta: 5 }]) {
    expect(() => { router.push(event as NormalizedStreamEvent); }).toThrow(/Invalid/);
  }
  router.finish();
  expect(events).toEqual([]);
});
