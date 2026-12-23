import { expect, test, vi } from "vitest";
import {
  createOmniChatStore, reduceToolCall, type ToolCallEvent, type ToolCallRecord,
} from "../../../../src/core";

const base = { id: "call", toolName: "lookup", messageId: "reply" };
const streaming: ToolCallRecord = { ...base, status: "input-streaming", argsText: "" };
const ready: ToolCallRecord = { ...base, status: "input-available", args: {} };
const gated = { ...ready, requiresApproval: true };
const waiting: ToolCallRecord = { ...gated, status: "awaiting-approval" };
const running: ToolCallRecord = { ...ready, status: "executing", startedAtMs: 20 };
const error = { code: "OFFLINE", message: "Unavailable", recoverable: true };
const delta = (text: string) => ({ type: "input-delta", delta: text } as const);
const end = { type: "input-end" } as const;
const request = { type: "request-approval", atMs: 10 } as const;
const approve = { type: "approve", atMs: 20 } as const;
const execute = { type: "execute", atMs: 20 } as const;
const cancel = { type: "cancel", atMs: 30, reason: "Stopped" } as const;
const deny = { type: "deny", reason: "Declined" } as const;
const success = { type: "success", atMs: 50, output: null } as const;
const failure = { type: "failure", atMs: 50, error } as const;

test("every incomplete prefix stays readable and can be continued without parsing errors", () => {
  const input = String.raw`{"query":"a \"quote\" and \u2603","items":[{"n":-1.25e+2},true,null]}`;
  let call: ToolCallRecord = streaming;
  for (const [index, char] of Array.from(input).entries()) {
    const unfinished: ToolCallRecord = reduceToolCall(call, end);
    expect(unfinished).toMatchObject({ status: "input-streaming", argsText: input.slice(0, index), inputError: "invalid-arguments" });
    expect(unfinished).not.toHaveProperty("args");
    call = reduceToolCall(unfinished, delta(char));
    expect(call).not.toHaveProperty("inputError");
  }
  expect(call).toMatchObject({ status: "input-streaming", argsText: input });
  const complete = reduceToolCall(call, end);
  expect(complete).toMatchObject({ status: "input-available", args: {
    query: 'a "quote" and ☃', items: [{ n: -125 }, true, null],
  } });
  expect(complete).not.toHaveProperty("argsText");
  expect(streaming.argsText).toBe("");
});

test("malformed, non-object and non-finite arguments cannot advance to execution", () => {
  for (const value of ["null", "true", "1", "[]", '"text"', '{"broken":}', "{}{}", '{"n":[1e999]}']) {
    const result = reduceToolCall(reduceToolCall(streaming, delta(value)), end);
    expect(result).toMatchObject({ status: "input-streaming", inputError: "invalid-arguments" });
    expect(() => reduceToolCall(result, execute)).toThrow(/transition/);
  }
});

test("parser depth limits leave input unexecutable while unexpected parser faults propagate", () => {
  const input = reduceToolCall(streaming, delta("{}"));
  const parse = vi.spyOn(JSON, "parse");
  try {
    parse.mockImplementationOnce(() => { throw new RangeError("Depth limit"); });
    expect(reduceToolCall(input, end)).toMatchObject({ status: "input-streaming", inputError: "invalid-arguments" });
    const fault = new Error("Unexpected parser failure");
    parse.mockImplementationOnce(() => { throw fault; });
    expect(() => reduceToolCall(input, end)).toThrow(fault);
  } finally {
    parse.mockRestore();
  }
});

test("the input limit applies to cumulative UTF-8 bytes across chunks", () => {
  const first = reduceToolCall(streaming, delta("é".repeat(512 * 1024 - 1)));
  const full = reduceToolCall(first, delta("é"));
  expect(() => reduceToolCall(full, delta("x"))).toThrow(RangeError);
  expect(reduceToolCall(first, delta("aa"))).toMatchObject({ status: "input-streaming" });
});

test("UTF-8 accounting handles a split surrogate pair and malformed fragments are rejected", () => {
  const first = reduceToolCall(streaming, delta("\ud83c"));
  expect(reduceToolCall(first, delta("\udf31"))).toMatchObject({ argsText: "🌱", argsBytes: 4 });
  expect(() => reduceToolCall(streaming, { type: "input-delta", delta: 123 } as unknown as ToolCallEvent))
    .toThrow(/string/);
});

test("the transition matrix rejects skipped approvals, repeated decisions and all terminal updates", () => {
  const actions = [delta("{}"), end, request, approve, deny, execute, cancel, success, failure];
  const cases: [ToolCallRecord, ToolCallEvent["type"][]][] = [
    [{ ...streaming, argsText: "{}" }, ["input-delta", "input-end"]],
    [ready, ["execute"]],
    [gated, ["request-approval"]],
    [waiting, ["approve", "deny", "cancel"]],
    [running, ["success", "failure", "cancel"]],
    [{ ...ready, status: "denied" }, []],
    [{ ...ready, status: "cancelled" }, []],
    [{ ...ready, status: "output-error", error }, []],
    [{ ...ready, status: "output-available", output: false }, []],
  ];
  for (const [call, allowed] of cases) {
    const original = structuredClone(call);
    for (const event of actions) {
      if (allowed.includes(event.type)) expect(reduceToolCall(call, event)).not.toBe(call);
      else expect(() => reduceToolCall(call, event)).toThrow(/transition/);
    }
    expect(call).toEqual(original);
  }
});

test("validated and edited arguments are owned by the reducer and cannot bypass approval", () => {
  const args = { stops: ["Central"] };
  const complete = reduceToolCall(streaming, { ...end, input: args });
  const approved = reduceToolCall(waiting, { ...approve, args });
  const pending = reduceToolCall(gated, { ...request, args });
  const automatic = reduceToolCall(ready, { ...execute, args });
  args.stops.push("Unexpected");
  for (const record of [complete, approved, pending, automatic]) {
    expect(record.args).toEqual({ stops: ["Central"] });
  }
  expect(() => reduceToolCall(gated, { ...execute, args })).toThrow(/transition/);
  expect(reduceToolCall(gated, { type: "invalid-input", atMs: 10 })).toMatchObject({
    status: "output-error", error: { code: "INVALID_ARGUMENTS" },
  });
  expect(reduceToolCall(ready, { type: "abort-input", atMs: 10 }).status).toBe("cancelled");
});

test("execution timing excludes approval and final results own their payload", () => {
  const approved = reduceToolCall(reduceToolCall(gated, request), approve);
  expect(approved).toMatchObject({ status: "executing", startedAtMs: 20 });
  const output = [{ count: 2 }];
  const result = reduceToolCall(approved, { ...success, output });
  output[0] = { count: 100 };
  expect(result).toMatchObject({ status: "output-available", output: [{ count: 2 }], durationMs: 30 });
  expect(reduceToolCall(running, failure)).toMatchObject({ status: "output-error", error, durationMs: 30 });
  expect(reduceToolCall(running, cancel)).toMatchObject({ status: "cancelled", reason: "Stopped", durationMs: 10 });
  expect(reduceToolCall(waiting, { type: "deny" })).toMatchObject({ status: "denied" });
  expect(reduceToolCall(waiting, cancel)).not.toHaveProperty("durationMs");
  expect(() => reduceToolCall(ready, { ...execute, atMs: NaN })).toThrow(/time/);
  expect(() => reduceToolCall(running, { ...success, atMs: 10 })).toThrow(/time/);
});

test("invalid terminal values cannot turn into successful null results or empty errors", () => {
  expect(() => reduceToolCall(running, { ...success, output: [Infinity] })).toThrow(/output/);
  expect(() => reduceToolCall(running, { ...failure, error: {} as typeof error })).toThrow(/error/);
  expect(() => reduceToolCall(ready, { type: "execute" } as ToolCallEvent)).toThrow(/time/);
});

function setup() {
  const recordMetric = vi.fn();
  const store = createOmniChatStore({
    instanceId: "tools", telemetry: { startSpan: vi.fn(), recordMetric },
  });
  store.dispatch({ type: "session/upsert", session: {
    id: "s", title: "session", pinned: false, archived: false, createdAtMs: 0, updatedAtMs: 0,
    tags: [], modelId: null, modelParameters: {},
  } });
  store.dispatch({ type: "message/append", message: {
    id: "reply", sessionId: "s", role: "assistant", parentId: null, createdAtMs: 0, parts: [],
  } });
  function send(toolCallId: string, event: ToolCallEvent) {
    store.dispatch({ type: "tool/transition", toolCallId, event });
  }
  return { ...store, recordMetric, send };
}

const start = {
  type: "tool/start", messageId: "reply", toolCallId: "a", toolName: "lookup", requiresApproval: true,
} as const;

test("interleaved tool calls keep separate buffers, interrupt queues, message parts and terminal metrics", () => {
  const { getState, dispatch, send, recordMetric } = setup();
  dispatch(start);
  dispatch({ ...start, toolCallId: "b" });
  send("a", delta('{"city":'));
  send("b", delta("{}"));
  send("b", end);
  send("b", request);
  send("a", delta('"Rome"}'));
  send("a", end);
  send("a", request);
  const previous = getState();
  expect(previous.messagesById.reply?.parts).toEqual([
    { id: "a", type: "tool-call", toolCallId: "a" }, { id: "b", type: "tool-call", toolCallId: "b" },
  ]);
  expect(previous.pendingInterrupts.map(item => item.toolCallId)).toEqual(["b", "a"]);
  expect(previous.toolCallsById.a).toMatchObject({ status: "awaiting-approval", args: { city: "Rome" } });
  expect(() => { send("a", execute); }).toThrow();
  expect(getState()).toBe(previous);
  send("b", deny);
  expect(getState().pendingInterrupts).toEqual([{ id: "a", toolCallId: "a", requestedAtMs: 10 }]);
  expect(getState().toolCallsById.a).toBe(previous.toolCallsById.a);
  send("a", approve);
  expect(getState().pendingInterrupts).toEqual([]);
  send("a", success);
  expect(getState().toolCallsById.a).toMatchObject({ status: "output-available", output: null });
  expect(previous.pendingInterrupts).toHaveLength(2);
  expect(recordMetric.mock.calls).toEqual([
    ["tool.status.count", 1, { tool: "lookup", status: "denied" }],
    ["tool.status.count", 1, { tool: "lookup", status: "output-available" }],
    ["tool.execution.duration_ms", 30, { tool: "lookup" }],
  ]);
});

test("store rejects conflicting IDs and invalid tool owners without partial writes", () => {
  const { dispatch, getState, send } = setup();
  dispatch({ type: "message/append", message: {
    id: "user", sessionId: "s", parentId: "reply", role: "user", createdAtMs: 0, parts: [],
  } });
  expect(() => { dispatch({ ...start, messageId: "user" }); }).toThrow(/assistant/);
  dispatch({ type: "session/select", sessionId: null });
  expect(() => { dispatch({ ...start, messageId: "reply" }); }).toThrow(/active session/);
  dispatch({ type: "session/select", sessionId: "s" });
  dispatch(start);
  dispatch({ type: "part/upsert", messageId: "reply", part: { type: "text", id: "text", text: "", isStreaming: false } });
  const before = getState();
  for (const action of [start, { ...start, toolCallId: " " }, { ...start, toolCallId: "text" },
    { ...start, toolCallId: "b", toolName: "" }, { ...start, toolCallId: "b", messageId: "missing" }]) {
    expect(() => { dispatch(action); }).toThrow();
  }
  expect(() => { send("constructor", approve); }).toThrow();
  expect(getState()).toBe(before);
});
