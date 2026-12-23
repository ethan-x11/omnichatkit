import { expect, test, vi } from "vitest";
import {
  ReasoningExtractor, StreamFrameRouter, createOmniChatStore,
  type ReasoningStreamEvent, type ReasoningExtractorOptions,
} from "../../../../src/core";

const text = (delta: string, partId = "answer") => ({ type: "text-delta", partId, delta } as const);
const reasoning = (delta: string) => ({ type: "reasoning-delta", delta } as const);

function setup(delimiters?: ReasoningExtractorOptions["delimiters"]) {
  let time = 0;
  const events: ReasoningStreamEvent[] = [];
  const parser = new ReasoningExtractor({
    ...(delimiters && { delimiters }),
    now: () => time,
    onEvent(event) { events.push(event); },
  });
  return {
    parser, events,
    at: (ms: number) => { time = ms; },
    visible: () => events.map(event => event.type === "text-delta" ? event.delta : "").join(""),
    completed: () => events.flatMap(event => event.type === "reasoning" && event.status === "complete" ? [event] : []),
  };
}

test("one-byte chunks never leak tag fragments or reasoning into the visible answer", () => {
  const { parser, visible, completed, at } = setup();
  const input = "Hi<think>sample</think>!";
  for (const [i, byte] of new TextEncoder().encode(input).entries()) {
    at(i);
    const delivered = parser.push(text(String.fromCharCode(byte)));
    const expected = i < 2 || i === input.length - 1;
    expect(delivered).toBe(expected);
    expect(visible()).toBe(i === 0 ? "H" : i === input.length - 1 ? "Hi!" : "Hi");
  }
  expect(completed()).toEqual([{
    id: "reasoning-1", type: "reasoning", status: "complete", text: "sample",
    startedAtMs: input.indexOf("sample"), durationMs: input.indexOf("!") - 1 - input.indexOf("sample"),
  }]);
});

test("every split of literal custom delimiters preserves surrounding Unicode and multiple blocks", () => {
  const input = "🌱[[?α?]]résumé[[?β?]]!";
  for (let i = 0; i <= input.length; i++) {
    const { parser, completed, visible } = setup({ open: "[[?", close: "?]]" });
    parser.push(text(input.slice(0, i)));
    parser.push(text(input.slice(i)));
    parser.finish();
    expect(visible()).toBe("🌱résumé!");
    expect(completed().map(part => [part.id, part.text])).toEqual([["reasoning-1", "α"], ["reasoning-2", "β"]]);
  }
});

test("a structured block emits immutable snapshots, then closes before the next answer or tool", () => {
  const { parser, events, at, completed } = setup();
  parser.push(reasoning(""));
  expect(events).toEqual([]);
  at(100);
  expect(parser.push(reasoning("sample"))).toBe(false);
  at(120);
  parser.push(text(""));
  parser.push(reasoning(" data"));
  at(145);
  expect(parser.push(text("visible"))).toBe(true);
  expect(events[0]).toMatchObject({ text: "sample", startedAtMs: 100, durationMs: null, status: "thinking" });
  expect(events[1]).toMatchObject({ text: "sample data", status: "thinking" });
  expect(events[2]).toMatchObject({ text: "sample data", durationMs: 45, status: "complete" });
  expect(events[3]).toEqual(text("visible"));
  parser.push(reasoning("next"));
  at(155);
  parser.push({ type: "tool-call", payload: {} });
  expect(completed()[1]).toMatchObject({ id: "reasoning-2", text: "next", durationMs: 10 });
  expect(events.at(-1)).toEqual({ type: "tool-call", payload: {} });
});

test("false prefixes, overlapping matches and empty blocks preserve literal text", () => {
  const { parser, visible, completed } = setup();
  parser.push(text("a<thi"));
  expect(visible()).toBe("a");
  parser.push(text("s <<think></think><think>2 </thi"));
  parser.push(text("s 3</think> <end"));
  parser.finish();
  expect(visible()).toBe("a<this < <end");
  expect(completed().map(part => part.text)).toEqual(["2 </this 3"]);
});

test("unfinished streams preserve pending text in its original channel and finish only once", () => {
  const first = setup();
  const second = setup();
  first.parser.push(text("plain <thi"));
  second.parser.push(text("<think>"));
  second.at(14);
  second.parser.push(text("unclosed</th"));
  first.parser.finish();
  first.parser.finish();
  second.at(80);
  second.parser.finish();
  expect(first.visible()).toBe("plain <thi");
  expect(second.visible()).toBe("");
  expect(second.completed()).toMatchObject([{ text: "unclosed</th", startedAtMs: 14, durationMs: 66 }]);
  expect(() => { second.parser.push(text("late")); }).toThrow(/closed/);
});

test("switching parts cannot join unrelated delimiter prefixes or move literal text to a new part", () => {
  const { parser, events } = setup();
  parser.push(text("<thi", "a"));
  parser.push(text("nk>test", "b"));
  expect(events).toEqual([text("<thi", "a"), text("nk>test", "b")]);
});

test("structured content inside a tagged block stays separate from visible Markdown", () => {
  const { parser, visible, completed, events } = setup();
  parser.push(text("<think>one"));
  parser.push(reasoning(" two"));
  parser.push(text("</think>"));
  expect(parser.push({ type: "a2ui", payload: {} })).toBe(true);
  parser.push({ type: "run-finished" });
  expect(completed().map(part => part.text)).toEqual(["one two"]);
  expect(visible()).toBe("");
  expect(events.at(-1)).toEqual({ type: "run-finished" });
});

test("metadata interleaved with split delimiters cannot expose the private channel", () => {
  const { parser, visible, completed } = setup();
  parser.push(text("<thi"));
  parser.push({ type: "state-delta", payload: {} });
  parser.push(text("nk>sample</th"));
  parser.push({ type: "state-delta", payload: {} });
  parser.push(text("ink>ok"));
  expect(visible()).toBe("ok");
  expect(completed().map(part => part.text)).toEqual(["sample"]);
});

test("a provider error finalizes structured content before the error event", () => {
  const { parser, events, at } = setup();
  parser.push(reasoning("partial"));
  at(25);
  parser.push({ type: "error", payload: "offline" });
  parser.finish();
  expect(events[1]).toMatchObject({ type: "reasoning", durationMs: 25, status: "complete" });
  expect(events[2]).toEqual({ type: "error", payload: "offline" });
});

test("rejects unusable delimiter pairs before accepting any text", () => {
  for (const delimiters of [{ open: "", close: "b" }, { open: "a", close: "" }, { open: "#", close: "#" }]) {
    expect(() => setup(delimiters)).toThrow(/delimiter/i);
  }
});

test("router, extractor and store keep timed reasoning separate and measure only visible TTFT", () => {
  vi.useFakeTimers();
  try {
    const store = createOmniChatStore({ instanceId: "test" });
    store.dispatch({ type: "session/upsert", session: {
      id: "s", title: "test", createdAtMs: 0, updatedAtMs: 0, pinned: false, archived: false,
      modelId: null, modelParameters: {}, tags: [],
    } });
    store.dispatch({ type: "message/append", message: {
      id: "m", sessionId: "s", parentId: null, role: "assistant", createdAtMs: 0, parts: [],
    } });
    const parser = new ReasoningExtractor({ onEvent(event) {
      if (event.type === "reasoning") store.dispatch({ type: "part/upsert", messageId: "m", part: event });
      if (event.type === "text-delta") store.dispatch({ type: "part/upsert", messageId: "m",
        part: { type: "text", id: event.partId, isStreaming: false, text: event.delta } });
    } });
    const recordMetric = vi.fn();
    const router = new StreamFrameRouter({
      onEvent: event => parser.push(event),
      telemetry: { startSpan: () => ({ end: vi.fn() }), recordMetric },
    });
    router.push(text("<thi"));
    vi.advanceTimersByTime(16);
    router.push(text("nk>sample"));
    vi.advanceTimersByTime(16);
    expect(recordMetric).not.toHaveBeenCalled();
    router.push(text("</think>answer"));
    vi.advanceTimersByTime(16);
    router.finish();
    parser.finish();
    expect(recordMetric.mock.calls[0]).toEqual(["chat.stream.ttft_ms", 48, undefined]);
    expect(store.getState().messagesById.m?.parts).toMatchObject([
      { type: "reasoning", text: "sample", durationMs: 16, status: "complete" },
      { type: "text", text: "answer" },
    ]);
  } finally {
    vi.useRealTimers();
  }
});
