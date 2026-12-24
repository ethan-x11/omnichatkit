import { afterEach, expect, test, vi } from "vitest";
import { createAGUIAdapter } from "../../../src/adapters/ag-ui";
import { createOmniChatStore, type NormalizedStreamEvent, type TransportAdapter } from "../../../src/core";

const url = "/agent";
const request = {
  threadId: "thread", runId: "run",
  messages: [{ id: "prompt", role: "user", content: "Hello" }],
} as const;
const surface = {
  version: "1.0", createSurface: { surfaceId: "trip", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json" },
} as const;
const action = {
  version: "1.0", action: { surfaceId: "trip", name: "open", sourceComponentId: "root",
    timestamp: "2026-12-23T12:00:00Z", context: {} },
} as const;
const start = { type: "RUN_STARTED", threadId: "thread", runId: "run" };
const end = { ...start, type: "RUN_FINISHED" };
const text = { type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "Hi 🚆" };
const frame = (data: unknown) => "data: " + JSON.stringify(data) + "\n\n";
const headers = { "Content-Type": "text/event-stream; charset=utf-8" };

function readBody(init?: RequestInit): unknown {
  if (typeof init?.body !== "string") throw new Error("Expected a JSON body");
  return JSON.parse(init.body) as unknown;
}

function stream(data: string, stride = 1) {
  const bytes = new TextEncoder().encode(data);
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += stride) controller.enqueue(bytes.slice(i, i + stride));
      controller.close();
    },
  }), { headers });
}

function fixture() {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const adapter = createAGUIAdapter({ url, fetch, headers: { "X-Demo": "yes" }, envelopeUrl: "/actions" });
  return { fetch, adapter };
}

async function collect(adapter: TransportAdapter, signal = new AbortController().signal, input = request) {
  const result: NormalizedStreamEvent[] = [];
  for await (const event of adapter.send({ ...input, signal })) result.push(event);
  return result;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("delivers each server tool result once per run, with or without a surface lookup", async () => {
  const { fetch, adapter } = fixture();
  const result = (toolCallId: string, content: string) => ({ type: "TOOL_CALL_RESULT", toolCallId, content });
  const events = [
    { type: "TOOL_CALL_START", toolCallId: "a", toolCallName: "display" },
    { type: "TOOL_CALL_START", toolCallId: "b", toolCallName: "clock" },
    // A result can only complete a call whose arguments have ended.
    result("b", "too early"),
    { type: "TOOL_CALL_ARGS", toolCallId: "a", delta: "{}" },
    { type: "TOOL_CALL_END", toolCallId: "a" }, { type: "TOOL_CALL_END", toolCallId: "b" },
    result("b", "09:00"), result("a", JSON.stringify(surface)), result("a", "again"), result("unknown", "stray"), end,
  ].map(frame).join("");
  fetch.mockResolvedValueOnce(stream(events)).mockResolvedValueOnce(stream(events))
    .mockResolvedValueOnce(stream(frame(result("a", "stale")) + frame(end)));
  const ordinary = await collect(adapter);
  expect(ordinary).toEqual([
    { type: "tool-call", payload: { type: "start", toolCallId: "a", toolName: "display" } },
    { type: "tool-call", payload: { type: "start", toolCallId: "b", toolName: "clock" } },
    { type: "tool-call", payload: { type: "input-delta", toolCallId: "a", delta: "{}" } },
    { type: "tool-call", payload: { type: "input-end", toolCallId: "a" } },
    { type: "tool-call", payload: { type: "input-available", toolCallId: "b", input: {} } },
    { type: "tool-call", payload: { type: "output-available", toolCallId: "b", output: "09:00" } },
    { type: "tool-call", payload: { type: "output-available", toolCallId: "a", output: JSON.stringify(surface) } },
    { type: "run-finished" },
  ]);
  const lookup = { ...request, a2ui: { toolName: "display" } };
  expect(await collect(adapter, undefined, lookup)).toEqual(ordinary);
  expect(readBody(fetch.mock.calls[1]?.[1])).not.toHaveProperty("a2ui");
  expect(await collect(adapter)).toEqual([{ type: "run-finished" }]);
});

test("posts an AG-UI run and normalizes split UTF-8, tool fragments, patches and custom A2UI in order", async () => {
  const { fetch, adapter } = fixture();
  const patch = [{ op: "add", path: "/city", value: "Kyoto" }];
  const frames = [
    start, { type: "TEXT_MESSAGE_START", messageId: "m" }, text,
    { type: "TOOL_CALL_START", toolCallId: "a", toolCallName: "weather", parentMessageId: "m" },
    { type: "TOOL_CALL_ARGS", toolCallId: "a", delta: '{"ci' },
    { type: "TOOL_CALL_ARGS", toolCallId: "a", delta: 'ty":"Kyoto"}' },
    { type: "TOOL_CALL_END", toolCallId: "a" }, { type: "STATE_DELTA", delta: patch },
    { type: "CUSTOM", name: "other", value: 42 }, { type: "CUSTOM", name: "a2ui", value: surface },
    end, text,
  ];
  fetch.mockResolvedValueOnce(stream("\ufeff: ping\r\n\r\n" + frames.map(frame).join("").replaceAll("\n", "\r\n")));
  expect(adapter.protocol).toBe("ag-ui");
  expect(await collect(adapter)).toEqual([
    { type: "run-started" }, { type: "text-delta", partId: "m", delta: text.delta },
    { type: "tool-call", payload: { type: "start", toolCallId: "a", toolName: "weather", parentMessageId: "m" } },
    { type: "tool-call", payload: { type: "input-delta", toolCallId: "a", delta: '{"ci' } },
    { type: "tool-call", payload: { type: "input-delta", toolCallId: "a", delta: 'ty":"Kyoto"}' } },
    { type: "tool-call", payload: { type: "input-end", toolCallId: "a" } },
    { type: "state-delta", payload: patch }, { type: "a2ui", payload: surface }, { type: "run-finished" },
  ]);
  const [target, init] = fetch.mock.calls[0] ?? [];
  expect(target).toBe(url);
  expect(init?.method).toBe("POST");
  expect(new Headers(init?.headers).get("Accept")).toBe("text/event-stream");
  expect(new Headers(init?.headers).get("X-Demo")).toBe("yes");
  expect(readBody(init)).toEqual({ ...request, context: [], tools: [], forwardedProps: {} });
});

test("SSE comments, event names, multiline data, CR and multiple records per chunk are supported", async () => {
  const { fetch, adapter } = fixture();
  const deletion = { version: "1.0", deleteSurface: { surfaceId: "trip" } };
  fetch.mockResolvedValueOnce(stream(': keepalive\revent: TEXT_MESSAGE_CONTENT\rdata:{"messageId":"m",\rdata: "delta":"OK"}\r\r' +
    frame({ type: "CUSTOM", name: "A2UI", value: [surface, deletion] }) + frame(end), 4096));
  expect(await collect(adapter)).toEqual([
    { type: "text-delta", partId: "m", delta: "OK" }, { type: "a2ui", payload: surface },
    { type: "a2ui", payload: deletion }, { type: "run-finished" },
  ]);
});

test("the core stream consumes AG-UI text and releases the run on its terminal event", async () => {
  const { adapter, fetch } = fixture();
  const store = createOmniChatStore({ instanceId: "sample" });
  store.dispatch({ type: "session/upsert", session: {
    id: "thread", title: "Travel", createdAtMs: 1, updatedAtMs: 1, pinned: false, archived: false,
    tags: [], modelId: null, modelParameters: {},
  } });
  store.dispatch({ type: "message/append", message: {
    id: "reply", sessionId: "thread", role: "assistant", parentId: null, parts: [], createdAtMs: 1,
  } });
  fetch.mockResolvedValueOnce(stream([start, text, { ...text, delta: "!" }, end].map(frame).join(""), 100));
  const run = store.startStream({ messageId: "reply", open: ({ signal }) => adapter.send({ ...request, signal }) });
  expect(await run.done).toBe("complete");
  expect(store.getState().messagesById.reply?.parts).toMatchObject([{ type: "text", text: "Hi 🚆!" }]);
  expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});

test("yields without waiting for EOF and cancels the reader when the consumer leaves", async () => {
  const cancel = vi.fn();
  const { fetch, adapter } = fixture();
  fetch.mockResolvedValueOnce(new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode(frame(text))); }, cancel,
  }), { headers }));
  for await (const event of adapter.send(request)) {
    expect(event.type).toBe("text-delta");
    break;
  }
  expect(cancel).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
});

test("outbound envelopes carry metadata outside the turn and validate both directions", async () => {
  const { fetch, adapter } = fixture();
  const signal = new AbortController().signal;
  const metadata = { threadId: "thread", a2uiRendererDataModel: { trip: { city: "Kyoto" } } };
  const send = () => adapter.sendProtocolEnvelope(action, metadata, signal);
  fetch.mockResolvedValueOnce(Response.json([surface])).mockResolvedValueOnce(Response.json(surface))
    .mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(Response.json([{}]));
  expect(await send()).toEqual([surface]);
  expect(fetch.mock.calls[0]?.[0]).toBe("/actions");
  expect(readBody(fetch.mock.calls[0]?.[1])).toEqual({ envelope: action, metadata });
  expect(await send()).toEqual([surface]);
  expect(await send()).toBeUndefined();
  await expect(send()).rejects.toThrow(/A2UI/);
  await expect(adapter.sendProtocolEnvelope({ version: "1.0", action: {} }, {}, signal)).rejects.toThrow(/A2UI/);
  expect(fetch).toHaveBeenCalledTimes(4);
});

test("rejects malformed or truncated streams and oversized raw frames before dispatch", async () => {
  const { fetch, adapter } = fixture();
  for (const data of [
    "data: {bad}\n\n", frame(null), frame({}), frame({ ...text, delta: 1 }),
    frame({ type: "TOOL_CALL_START", toolCallId: "x" }), frame({ type: "STATE_DELTA", delta: {} }),
    frame({ type: "TOOL_CALL_ARGS", toolCallId: "x", delta: null }),
    frame({ type: "CUSTOM", name: "a2ui", value: { version: "v1.0" } }),
    frame({ type: "CUSTOM", name: "a2ui", value: {
      version: "1.0", updateComponents: {
        surfaceId: "trip", components: [{ id: "root", component: "Text", text: { "@unknown": true } }],
      },
    } }),
    frame(start) + frame(text), "",
  ]) {
    fetch.mockResolvedValueOnce(stream(data, 10));
    await expect(collect(adapter)).rejects.toThrow();
  }
  const small = createAGUIAdapter({ url, fetch, maxFrameBytes: 64 });
  fetch.mockResolvedValueOnce(stream("data: " + "a".repeat(70), 5));
  await expect(collect(small)).rejects.toThrow(/maxFrameBytes/);
  fetch.mockResolvedValueOnce(stream("data: " + "a".repeat(30) + "\ndata: " + "a".repeat(30) + "\n\n"));
  await expect(collect(small)).rejects.toThrow(/maxFrameBytes/);
  fetch.mockResolvedValueOnce(Response.json(surface));
  await expect(small.sendProtocolEnvelope(action, {}, new AbortController().signal)).rejects.toThrow(/maxFrameBytes/);
});

test("terminal errors close the run and HTTP failures omit private response text", async () => {
  const { fetch, adapter } = fixture();
  fetch.mockResolvedValueOnce(stream(frame({ type: "RUN_ERROR", code: "BUSY", message: "Try later" }) + frame(end)));
  expect(await collect(adapter)).toEqual([{ type: "error", payload: { code: "BUSY", message: "Try later" } }]);
  fetch.mockResolvedValueOnce(new Response("secret", { status: 403 }));
  await expect(collect(adapter)).rejects.toThrow("AG-UI request failed (HTTP 403)");
  fetch.mockResolvedValueOnce(Response.json({}));
  await expect(collect(adapter)).rejects.toThrow(/event-stream/);
  fetch.mockResolvedValueOnce(new Response(null, { headers }));
  await expect(collect(adapter)).rejects.toThrow(/body/i);
});

test("abort and idle timeout release pending reads without scheduling another request", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn<typeof globalThis.fetch>();
  const cancel = vi.fn();
  fetch.mockImplementation(() => Promise.resolve(new Response(new ReadableStream({ cancel }), { headers })));
  vi.stubGlobal("fetch", fetch);
  const adapter = createAGUIAdapter({ url, timeoutMs: 100 });
  const controller = new AbortController();
  const reading = expect(collect(adapter, controller.signal)).rejects.toThrow(/abort/i);
  await vi.advanceTimersByTimeAsync(1);
  controller.abort();
  await reading;
  await expect(collect(adapter, controller.signal)).rejects.toThrow(/abort/i);
  const timeout = expect(collect(adapter)).rejects.toThrow(/timeout/i);
  await vi.advanceTimersByTimeAsync(100);
  await timeout;
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

test("abort discards already buffered events in a single chunk", async () => {
  const { adapter, fetch } = fixture();
  const controller = new AbortController();
  fetch.mockResolvedValueOnce(stream(frame(start) + frame(text) + frame(end), 4096));
  const events = adapter.send({ ...request, signal: controller.signal })[Symbol.asyncIterator]();
  await events.next();
  controller.abort();
  await expect(events.next()).rejects.toThrow(/abort/i);
});

test("an aborted fetch body preserves the timeout, while unexpected cleanup errors are surfaced", async () => {
  vi.useFakeTimers();
  const { fetch } = fixture();
  const adapter = createAGUIAdapter({ url, fetch, timeoutMs: 50 });
  for (const complete of [false, true]) {
    fetch.mockResolvedValueOnce(new Response(new ReadableStream({
      start(controller) {
        if (complete) controller.enqueue(new TextEncoder().encode(frame(end)));
      },
      cancel() { throw new Error("Cancel failed"); },
    }), { headers }));
    const result = expect(collect(adapter)).rejects.toThrow(complete ? /Cancel failed/ : /timeout/);
    await vi.advanceTimersByTimeAsync(50);
    await result;
  }
});

test("large frames grow within the configured bound and optional fields survive", async () => {
  const { adapter, fetch } = fixture();
  const long = "🚆".repeat(1600);
  fetch.mockResolvedValueOnce(stream("\n: ping\n\nevent\n" + frame({ ...text, delta: long }) +
    frame({ type: "RUN_ERROR", message: "Unavailable" }), 4000));
  expect(await collect(adapter)).toEqual([
    { type: "text-delta", partId: "m", delta: long },
    { type: "error", payload: { code: "RUN_ERROR", message: "Unavailable" } },
  ]);
  expect(() => createAGUIAdapter({ url, timeoutMs: 0 })).toThrow();
  expect(() => createAGUIAdapter({ url, maxFrameBytes: 0 })).toThrow();
  expect(() => createAGUIAdapter({ url: " " })).toThrow();
  fetch.mockResolvedValueOnce(Response.json([surface]));
  await createAGUIAdapter({ url, fetch }).sendProtocolEnvelope(action, {}, new AbortController().signal);
  expect(fetch.mock.calls[1]?.[0]).toBe(url);
});
