import { expect, test, vi } from "vitest";
import { createClassicAdapter, type ClassicAdapterOptions } from "../../../src/adapters/classic";
import type { NormalizedStreamEvent, TransportSendRequest } from "../../../src/core";

const request: TransportSendRequest = {
  threadId: "rail", runId: "r", messages: [{ id: "1", role: "user", content: "Kyoto" }],
};
const start = { type: "run-started" };
const finish = { type: "run-finished" };
const text = (delta: string, partId = "r") => ({ type: "text-delta", partId, delta });
const sse = (...frames: unknown[]) => frames.map(frame =>
  "data: " + (typeof frame === "string" ? frame : JSON.stringify(frame)) + "\r\n\r\n").join("");

function fixture(body: string, type = "text/event-stream", options: Partial<ClassicAdapterOptions> = {}) {
  const fetch = vi.fn<typeof globalThis.fetch>(() => {
    const bytes = new TextEncoder().encode(body);
    const stream = new ReadableStream<Uint8Array>({ start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    } });
    return Promise.resolve(new Response(stream, { headers: { "content-type": type } }));
  });
  const adapter = createClassicAdapter({ url: "/chat", fetch, ...options });
  async function collect(input = request) {
    const events: NormalizedStreamEvent[] = [];
    for await (const event of adapter.send(input)) events.push(event);
    return events;
  }
  function requestBody(): unknown {
    const value = fetch.mock.calls[0]?.[1]?.body;
    if (typeof value !== "string") throw new Error("Expected JSON request");
    return JSON.parse(value) as unknown;
  }
  return { adapter, fetch, collect, body: requestBody };
}

test("explicit delivery preferences reach both Classic body formats", async () => {
  const json = fixture('{"content":"OK"}', "application/json", { chatApiSchema: { apiRequestSchema: { extraBody: { stream: true } } } });
  expect(await json.collect({ ...request, streaming: false })).toEqual([start, text("OK"), finish]);
  expect(json.body()).toMatchObject({ stream: false });
  const stream = fixture(sse("[DONE]"));
  await stream.collect({ ...request, streaming: true });
  expect(stream.body()).toMatchObject({ stream: true });
});

test("UI streams preserve part IDs, reasoning, tool input and output, data and completion across byte splits", async () => {
  const tool = { toolCallId: "t", toolName: "find" };
  const ui = { version: "1.0", deleteSurface: { surfaceId: "old" } };
  const { adapter, collect, body } = fixture(sse(
    { type: "start", messageId: "msg" }, { type: "start-step" }, { type: "text-start", id: "p" },
    { type: "text-delta", id: "p", delta: "京都" }, { type: "text-end", id: "p" },
    { type: "reasoning-delta", id: "note", delta: "route" },
    { type: "tool-input-start", ...tool }, { type: "tool-input-delta", toolCallId: "t", inputTextDelta: "{}" },
    { type: "tool-input-available", ...tool, input: {} },
    { type: "tool-output-available", toolCallId: "t", output: 2 },
    { type: "data-a2ui", data: ui }, { type: "data-weather", data: { temp: 18 } },
    { type: "finish-step" }, { type: "finish" }, "[DONE]",
  ));
  expect(adapter.protocol).toBe("classic");
  expect(await collect()).toEqual([start, text("京都", "p"), { type: "reasoning-delta", delta: "route" },
    { type: "tool-call", payload: { type: "start", ...tool } },
    { type: "tool-call", payload: { type: "input-delta", toolCallId: "t", delta: "{}" } },
    { type: "tool-call", payload: { type: "input-available", ...tool, input: {} } },
    { type: "tool-call", payload: { type: "output-available", toolCallId: "t", output: 2 } },
    { type: "a2ui", payload: ui }, { type: "state-delta", payload: { type: "data-weather", data: { temp: 18 } } }, finish]);
  expect(body()).toEqual({ id: "rail", messages: [{ id: "1", role: "user", parts: [{ type: "text", text: "Kyoto" }] }],
    trigger: "submit-message" });
});

test("client tool results follow the AI SDK message format", async () => {
  const { collect, body } = fixture(sse("[DONE]"));
  const call = (id: string, args: string) => ({ id, type: "function", function: { name: "reserve", arguments: args } });
  await collect({ ...request, messages: [...request.messages,
    { id: "r-calls", role: "assistant", toolCalls: [call("a", '{"seats":3}'), call("b", "{}")] },
    { id: "a-result", role: "tool", toolCallId: "a", content: '{"code":"R7"}' },
    { id: "b-result", role: "tool", toolCallId: "b", content: '{"status":"denied"}' },
  ] });
  const part = { type: "tool-reserve", state: "output-available" };
  expect(body()).toMatchObject({ messages: [{ role: "user" }, { id: "r-calls", role: "assistant", parts: [
    { ...part, toolCallId: "a", input: { seats: 3 }, output: { code: "R7" } },
    { ...part, toolCallId: "b", input: {}, output: { status: "denied" } },
  ] }] });
  expect(JSON.stringify(body())).not.toContain("toolCalls");
});

test("legacy Data Stream handles line frames, tools and multi-step messages", async () => {
  const { collect } = fixture([
    'f:{"messageId":"m"}', '0:"Hi 🚄"', 'g:"plan"', '2:[1]', '8:[]',
    'b:{"toolCallId":"a","toolName":"plan"}', 'c:{"toolCallId":"a","argsTextDelta":"{}"}',
    '9:{"toolCallId":"a","toolName":"plan","args":{}}', 'a:{"toolCallId":"a","result":1}',
    'e:{"finishReason":"tool-calls"}', '0:"!"', 'd:{"finishReason":"stop"}',
  ].join("\r\n"), "text/plain; charset=utf-8");
  expect(await collect()).toEqual([start, text("Hi 🚄"), { type: "reasoning-delta", delta: "plan" },
    { type: "state-delta", payload: [1] }, { type: "state-delta", payload: [] },
    ...["start", "input-delta", "input-available", "output-available"].map(type =>
      ({ type: "tool-call", payload: expect.objectContaining({ type, toolCallId: "a" }) as unknown })),
    text("!"), finish]);
});

test("legacy request keys and JSONPath select REST content without leaking transport details", async () => {
  const { collect, body } = fixture('{"choices":[{"message":{"text":"Kyoto"}}]}', "application/json", {
    chatApiSchema: {
      apiRequestSchema: { messagesKey: "history", userMessageKey: "query", extraBody: { model: "sample" } },
      apiResponseSchema: { contentPath: "$.choices[0].message.text" },
    },
  });
  expect(await collect({ ...request, signal: new AbortController().signal })).toEqual([start, text("Kyoto"), finish]);
  expect(body()).toEqual({ history: request.messages, query: "Kyoto", model: "sample" });
});

test("schema transforms receive the mapped body and raw SSE chunks, supporting a custom endpoint", async () => {
  const { collect, body } = fixture(sse({ token: "a" }, { token: "b" }, "[DONE]"), undefined, {
    chatApiSchema: {
      apiRequestSchema: { transform: payload => ({ history: payload.messages ?? [] }) },
      apiResponseSchema: { transform: raw => ({ role: "assistant", content: typeof raw.token === "string" ? raw.token : "" }) },
    },
  });
  expect(await collect()).toEqual([start, text("a"), text("b"), finish]);
  expect(body()).toEqual({ history: request.messages });
});

test("REST defaults and dot paths, mapped SSE and SDK termination", async () => {
  expect(await fixture('{"content":"Hi"}', "application/json").collect()).toEqual([start, text("Hi"), finish]);
  expect(await fixture(sse({ reply: { text: "A" } }), undefined, {
    chatApiSchema: { apiResponseSchema: { contentPath: "reply.text" } },
  }).collect()).toEqual([start, text("A"), finish]);
  expect(await fixture(sse({ type: "text-delta", id: "t", delta: "Hi" }, "[DONE]")).collect())
    .toEqual([start, text("Hi", "t"), finish]);
});

test("stream errors and aborts terminate without a success event", async () => {
  for (const f of [fixture(sse({ type: "error", errorText: "failed" })), fixture(sse({ type: "abort" })),
    fixture('3:"failure"\n', "text/plain")]) {
    expect(await f.collect()).toEqual([start, expect.objectContaining({ type: "error" })]);
  }
  const controller = new AbortController();
  controller.abort();
  await expect(fixture("").collect({ ...request, signal: controller.signal })).rejects.toThrow(/aborted/);
});

test("rejects broken, truncated, invalid and oversized frames", async () => {
  for (const bad of [
    fixture(sse({ type: "start" })), fixture(sse({ type: "text-delta", delta: "x" })),
    fixture(sse({ type: "reasoning-delta", delta: 4 })), fixture(sse({ type: "data-a2ui", data: {} })),
    fixture(sse({ type: "tool-input-start" })), fixture(sse(null)), fixture(sse("bad json")), fixture("", "text/html"),
    fixture(sse({ type: "tool-input-available", toolCallId: "t" })),
    fixture(sse({ type: "tool-output-available", toolCallId: "t" })),
    fixture("a:{}", "text/plain"), fixture("2:{}", "text/plain"),
    fixture("0:\"hi\"\n", "text/plain"), fixture("bad\n", "text/plain"), fixture('0:"abcdef"', "text/plain", { maxFrameBytes: 5 }),
    fixture(sse({ type: "start" }), undefined, { maxFrameBytes: 5 }), fixture("{}", "application/json"),
    fixture("[]", "application/json"), fixture('{"reply":{"text":false}}', "application/json", {
      chatApiSchema: { apiResponseSchema: { contentPath: "reply.text" } },
    }),
  ]) await expect(bad.collect()).rejects.toThrow();
  for (const contentPath of ["$.x[*]", "x..y", "__proto__.name", "a.constructor", "a[1]oops"]) {
    expect(() => createClassicAdapter({ url: "/chat", chatApiSchema: { apiResponseSchema: { contentPath } } })).toThrow();
  }
  expect(() => createClassicAdapter({ url: " " })).toThrow();
});

test("preserves native UI parts and approval responses, skips heartbeats and reports error finishes", async () => {
  const approval = { type: "tool-approval-response", approvalId: "a", approved: true };
  const { collect, body } = fixture(sse("", approval, { type: "finish", finishReason: "error" }));
  const messages = [{ id: "p", role: "user", parts: [{ type: "text", text: "Hi" }] }];
  expect(await collect({ ...request, messages })).toEqual([start,
    { type: "tool-call", payload: { ...approval, type: "approval-response" } },
    { type: "error", payload: { code: "STREAM_ERROR" } }]);
  expect(body()).toMatchObject({ messages });
});

test("large data lines, empty history and missing custom paths", async () => {
  const delta = "a".repeat(4100);
  const { collect, body } = fixture('0:"' + delta + '"\nd:{}', "text/plain", {
    chatApiSchema: { apiRequestSchema: { userMessageKey: "q" } },
  });
  expect(await collect({ ...request, messages: [] })).toEqual([start, text(delta), finish]);
  expect(body()).toEqual({ messages: [], q: "" });
  await expect(fixture('{"reply":null}', "application/json", {
    chatApiSchema: { apiResponseSchema: { contentPath: "reply.text" } },
  }).collect()).rejects.toThrow(/Missing/);
});

test("aborting during a batched A2UI frame stops delivery", async () => {
  const ui = { version: "1.0", deleteSurface: { surfaceId: "old" } };
  const { adapter } = fixture(sse({ type: "data-a2ui", data: [ui, ui] }));
  const controller = new AbortController();
  const events = adapter.send({ ...request, signal: controller.signal })[Symbol.asyncIterator]();
  await events.next();
  await events.next();
  controller.abort();
  await expect(events.next()).rejects.toThrow(/aborted/);
});
