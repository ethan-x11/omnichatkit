import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createOmniChatStore, ResumableStreamError, type NormalizedStreamEvent, type StreamRequest,
} from "../../../../src/core";

const text = (delta: string) => ({ type: "text-delta", partId: "body", delta } as const);

function setup() {
  const store = createOmniChatStore({ instanceId: "test" });
  for (const id of ["first", "second"]) {
    store.dispatch({ type: "session/upsert", session: {
      id, title: id, createdAtMs: 0, updatedAtMs: 0, pinned: false, archived: false,
      tags: [], modelId: null, modelParameters: {},
    } });
  }
  store.dispatch({ type: "message/append", message: {
    id: "reply", sessionId: "first", parentId: null, createdAtMs: 0, role: "assistant", parts: [],
  } });
  return store;
}

function pendingSource() {
  let release: (value: IteratorResult<NormalizedStreamEvent>) => void = () => { throw new Error("No pending read"); };
  const close = vi.fn(() => Promise.resolve({ done: true as const, value: undefined }));
  const open = vi.fn<(request: StreamRequest) => AsyncIterable<NormalizedStreamEvent>>(() => ({
    [Symbol.asyncIterator]() {
      let first = true;
      return {
        next() {
          if (first) {
            first = false;
            return Promise.resolve({ done: false as const, value: text("partial") });
          }
          return new Promise<IteratorResult<NormalizedStreamEvent>>(resolve => { release = resolve; });
        },
        return: close,
      };
    },
  }));
  return { open, close, late: () => { release({ done: false, value: text("stale") }); } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test.each(["complete", "error", "stopped"])("non-streaming delivery on %s", async outcome => {
  const store = setup();
  const events: string[] = [];
  const published: number[] = [];
  store.subscribe(state => {
    const count = state.messagesById.reply?.parts.length;
    if (count) published.push(count);
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const run = store.startStream({
    messageId: "reply", streaming: false, onEvent: event => { events.push(event.type); },
    async *open() {
      yield { type: "reasoning-delta", delta: "Notes" };
      yield text("First ");
      yield { type: "tool-call", payload: {} };
      await gate;
      yield text("second");
      if (outcome === "error") throw new Error("disconnected");
      yield { type: "run-finished" };
    },
  });
  const parts = () => store.getState().messagesById.reply?.parts;
  await vi.advanceTimersByTimeAsync(50);
  expect(events).toEqual(["tool-call"]);
  expect(parts()).toEqual([]);
  if (outcome === "stopped") run.stop();
  release();
  expect(await run.done).toBe(outcome);
  if (outcome === "complete") {
    expect(published).toEqual([2]);
    expect(parts()).toMatchObject([
      { type: "reasoning", text: "Notes", status: "complete", durationMs: null },
      { type: "text", text: "First second", isStreaming: false },
    ]);
  } else expect(parts()).toEqual([]);
});

test.each([true, false])("repeated text IDs split only at live tool boundaries with streaming %s", async streaming => {
  const store = setup();
  const parts = () => store.getState().messagesById.reply?.parts ?? [];
  const run = store.startStream({
    messageId: "reply", streaming,
    onEvent(event) {
      if (event.type === "tool-call" && typeof event.payload === "string") {
        store.dispatch({ type: "tool/start", messageId: "reply", toolCallId: event.payload, toolName: "lookup" });
      }
    },
    async *open() {
      yield text("Start");
      yield { type: "tool-call", payload: "one" };
      yield text("Mid");
      yield text("dle");
      yield { type: "tool-call", payload: "two" };
      yield text("End");
      yield await Promise.resolve({ type: "run-finished" as const });
    },
  });
  expect(await run.done).toBe("complete");
  expect(parts()).toMatchObject([
    { type: "text", text: "Start" }, { type: "tool-call", toolCallId: "one" },
    { type: "text", text: "Middle" }, { type: "tool-call", toolCallId: "two" },
    { type: "text", text: "End" },
  ]);
  expect(new Set(parts().map(part => part.id)).size).toBe(5);
});

test.each([true, false])("non-streaming rejects conflicting IDs with explicit finish %s", async explicit => {
  const store = setup();
  const run = store.startStream({ messageId: "reply", streaming: false, async *open() {
    yield { type: "reasoning-delta", delta: "Notes" };
    yield { ...text("invalid"), partId: "reasoning-1" };
    if (explicit) yield await Promise.resolve({ type: "run-finished" as const });
  } });
  expect(await run.done).toBe("error");
  expect(store.getState().messagesById.reply?.parts).toEqual([]);
});

test("a stopped run drains queued text, closes pending reads once and ignores late data after restart", async () => {
  const store = setup();
  const source = pendingSource();
  const run = store.startStream({ messageId: "reply", open: source.open });
  await vi.advanceTimersByTimeAsync(0);
  const signal = source.open.mock.calls[0]?.[0].signal;
  expect(signal?.aborted).toBe(false);
  expect(() => store.startStream({ messageId: "reply", open: source.open })).toThrow(/stream/);
  run.stop();
  run.stop();
  expect(signal?.aborted).toBe(true);
  expect(source.close).toHaveBeenCalledOnce();
  expect(await run.done).toBe("stopped");
  expect(store.getState().messagesById.reply?.parts).toEqual([
    { type: "text", id: "body", text: "partial", isStreaming: false },
  ]);
  const next = pendingSource();
  const second = store.startStream({ messageId: "reply", open: next.open });
  source.late();
  await vi.advanceTimersByTimeAsync(16);
  run.stop();
  expect(store.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "partialpartial", isStreaming: true });
  store.stopStream();
  expect(await second.done).toBe("stopped");
  expect(vi.getTimerCount()).toBe(0);
});

test("only a valid change of session tears down a running request", async () => {
  const store = setup();
  const source = pendingSource();
  const run = store.startStream({ messageId: "reply", open: source.open });
  await vi.advanceTimersByTimeAsync(0);
  await store.selectSession("first");
  await expect(store.selectSession("missing")).rejects.toThrow(/session/);
  expect(source.close).not.toHaveBeenCalled();
  store.dispatch({ type: "session/select", sessionId: "second" });
  expect(await run.done).toBe("stopped");
  expect(source.open.mock.calls[0]?.[0].signal.aborted).toBe(true);
  expect(store.getState()).toMatchObject({ activeSessionId: "second", stream: { status: "idle", abortControllerId: null } });
  source.late();
  await vi.runAllTimersAsync();
  expect(store.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "partial" });
});

test("resumption keeps the parser and exact cursor while rotating abort signals", async () => {
  const store = setup();
  const open = vi.fn(async function* ({ cursor }: StreamRequest) {
    if (cursor === null) {
      yield await Promise.resolve(text("Hi<thi"));
      throw new ResumableStreamError("cursor-1");
    }
    yield text("nk>sample</think> there");
    yield { type: "run-finished" } as const;
  });
  const run = store.startStream({ messageId: "reply", open, random: () => 0 });
  await vi.advanceTimersByTimeAsync(399);
  expect(store.getState().stream.status).toBe("reconnecting");
  expect(open).toHaveBeenCalledOnce();
  expect(open.mock.calls[0]?.[0].signal.aborted).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(await run.done).toBe("complete");
  expect(open.mock.calls[1]?.[0].cursor).toBe("cursor-1");
  expect(open.mock.calls[1]?.[0].signal).not.toBe(open.mock.calls[0]?.[0].signal);
  expect(store.getState().messagesById.reply?.parts).toMatchObject([
    { type: "text", text: "Hi there", isStreaming: false },
    { type: "reasoning", text: "sample", status: "complete" },
  ]);
  expect(store.getState().stream.status).toBe("idle");
  expect(vi.getTimerCount()).toBe(0);
});

test("three failed retries retain every accepted delta and completed tool result verbatim", async () => {
  const store = setup();
  store.dispatch({ type: "tool/start", messageId: "reply", toolCallId: "call", toolName: "lookup" });
  for (const event of [
    { type: "input-delta", delta: "{}" }, { type: "input-end" }, { type: "execute", atMs: 0 },
    { type: "success", atMs: 10, output: "done" },
  ] as const) store.dispatch({ type: "tool/transition", toolCallId: "call", event });
  const original = store.getState().toolCallsById.call;
  const open = vi.fn(async function* ({ cursor }: StreamRequest) {
    const next = String(Number(cursor) + 1);
    yield await Promise.resolve(text(next));
    throw new ResumableStreamError(next);
  });
  const run = store.startStream({ messageId: "reply", open, random: () => 0.5 });
  for (const [index, delay] of [500, 1000, 2000].entries()) {
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(open).toHaveBeenCalledTimes(index + 1);
    expect(store.getState().stream.status).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(await run.done).toBe("error");
  expect(open.mock.calls.map(([request]) => request.cursor)).toEqual([null, "1", "2", "3"]);
  expect(open.mock.calls.every(([request]) => request.signal.aborted)).toBe(true);
  expect(store.getState().stream).toMatchObject({ status: "error", lastError: { recoverable: true } });
  expect(store.getState().messagesById.reply?.parts).toMatchObject([
    { type: "tool-call", toolCallId: "call" }, { type: "text", text: "1234", isStreaming: false },
  ]);
  expect(store.getState().toolCallsById.call).toBe(original);
  expect(vi.getTimerCount()).toBe(0);
});

test("unmount cleanup and switching sessions clear pending retries", async () => {
  for (const switchSession of [true, false]) {
    const store = setup();
    const open = vi.fn(() => { throw new ResumableStreamError("1"); });
    const run = store.startStream({ messageId: "reply", open });
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(1);
    if (switchSession) await store.selectSession(null);
    else store.stopStream();
    expect(await run.done).toBe("stopped");
    expect(vi.getTimerCount()).toBe(0);
    await vi.runAllTimersAsync();
    expect(open).toHaveBeenCalledOnce();
  }
});

test("non-resumable failures are never replayed or copied into UI errors", async () => {
  for (const error of [new Error("private details"), new ResumableStreamError(" ")]) {
    const store = setup();
    const open = vi.fn(async function* () {
      yield await Promise.resolve(text("accepted"));
      throw error;
    });
    const run = store.startStream({ messageId: "reply", open });
    expect(await run.done).toBe("error");
    expect(open).toHaveBeenCalledOnce();
    expect(store.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "accepted", isStreaming: false });
    expect(store.getState().stream.lastError?.message).not.toContain("private");
    expect(vi.getTimerCount()).toBe(0);
  }
});

test("natural completion drains the last batch and explicit error frames never replay", async () => {
  for (const fail of [true, false]) {
    const store = setup();
    const onEvent = vi.fn();
    const run = store.startStream({
      messageId: "reply", onEvent,
      async *open() {
        yield await Promise.resolve({ type: "run-started" } as const);
        yield text("a");
        yield { type: "state-delta", payload: {} };
        yield text("b");
        if (fail) yield { type: "error", payload: "private" };
      },
    });
    expect(await run.done).toBe(fail ? "error" : "complete");
    expect(onEvent).toHaveBeenCalledWith({ type: "state-delta", payload: {} });
    expect(store.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "ab", isStreaming: false });
    expect(vi.getTimerCount()).toBe(0);
  }
});

test("stopping from a streaming subscriber blocks publication of the newly read frame", async () => {
  const store = setup();
  const source = pendingSource();
  const unsubscribe = store.subscribe(state => {
    if (state.stream.status === "streaming") store.stopStream();
  });
  const run = store.startStream({ messageId: "reply", open: source.open });
  expect(await run.done).toBe("stopped");
  expect(store.getState().messagesById.reply?.parts).toEqual([]);
  unsubscribe();
});

test("iterator cleanup failures cannot strand an active run", async () => {
  const store = setup();
  const source = pendingSource();
  source.close.mockImplementationOnce(() => { throw new Error("cleanup failed"); });
  const run = store.startStream({ messageId: "reply", open: source.open });
  await vi.advanceTimersByTimeAsync(0);
  run.stop();
  expect(await run.done).toBe("stopped");
  expect(store.getState().stream.activeMessageId).toBeNull();
});

test("an invalid final part cannot overwrite a tool or leave a dangling controller", async () => {
  const store = setup();
  store.dispatch({ type: "tool/start", toolCallId: "body", messageId: "reply", toolName: "lookup" });
  store.startStream({
    messageId: "reply",
    async *open() { yield await Promise.resolve(text("conflicting")); },
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(store.getState().stream).toMatchObject({ status: "error", abortControllerId: null });
  expect(store.getState().messagesById.reply?.parts[0]?.type).toBe("tool-call");
});

test("only the matching controller can finish a managed request through dispatch", async () => {
  const store = setup();
  for (const failed of [true, false]) {
    const source = pendingSource();
    const run = store.startStream({ messageId: "reply", open: source.open });
    const abortControllerId = store.getState().stream.abortControllerId;
    if (!abortControllerId) throw new Error("Missing active controller");
    store.dispatch({ type: "stream/finish", abortControllerId: "old" });
    expect(source.close).not.toHaveBeenCalled();
    store.dispatch({ type: "stream/finish", abortControllerId,
      ...(failed && { error: { code: "TEST", message: "Unavailable", recoverable: true } }) });
    expect(await run.done).toBe(failed ? "error" : "complete");
    expect(source.close).toHaveBeenCalledOnce();
  }
});

test("a subscriber can stop before opening or while draining a disconnected batch", async () => {
  for (const immediate of [true, false]) {
    const store = setup();
    const open = vi.fn(async function* () {
      yield await Promise.resolve(text("keep"));
      throw new ResumableStreamError("1");
    });
    const unsubscribe = store.subscribe(state => {
      if (immediate ? state.stream.status === "connecting" : state.messagesById.reply?.parts.length) {
        store.stopStream();
      }
    });
    const run = store.startStream({ messageId: "reply", open });
    expect(await run.done).toBe("stopped");
    expect(open).toHaveBeenCalledTimes(immediate ? 0 : 1);
    expect(vi.getTimerCount()).toBe(0);
    unsubscribe();
  }
});

test("a rejected read after abort cannot reconnect or mark the stopped run as failed", async () => {
  const store = setup();
  const run = store.startStream({ messageId: "reply", open({ signal }) {
    return { [Symbol.asyncIterator]: () => ({
      next: () => new Promise<IteratorResult<NormalizedStreamEvent>>((_resolve, reject) => {
        signal.addEventListener("abort", () => { reject(new ResumableStreamError("1")); }, { once: true });
      }),
    }) };
  } });
  run.stop();
  expect(await run.done).toBe("stopped");
  expect(store.getState().stream.status).toBe("idle");
  expect(vi.getTimerCount()).toBe(0);
});

test("a final buffered delimiter cannot overwrite an existing tool part", async () => {
  const store = setup();
  store.dispatch({ type: "tool/start", toolCallId: "body", messageId: "reply", toolName: "lookup" });
  const run = store.startStream({ messageId: "reply",
    async *open() { yield await Promise.resolve(text("<thi")); },
  });
  expect(await run.done).toBe("error");
  expect(store.getState().messagesById.reply?.parts[0]?.type).toBe("tool-call");
});

test("oversized frames are terminal even for a resumable source", async () => {
  const store = setup();
  const open = vi.fn(async function* () {
    yield await Promise.resolve(text("x".repeat(128)));
    throw new ResumableStreamError("oversized");
  });
  const run = store.startStream({ messageId: "reply", maxFrameBytes: 64, open });
  expect(await run.done).toBe("error");
  expect(open).toHaveBeenCalledOnce();
  expect(store.getState().messagesById.reply?.parts).toEqual([]);
});
