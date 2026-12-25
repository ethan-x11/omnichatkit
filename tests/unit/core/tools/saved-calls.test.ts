import { expect, test } from "vitest";
import {
  createApiSessionAdapter, createMemorySessionAdapter, createOmniChatStore, withToolCalls,
  type CanonicalMessage, type MessagePart, type ToolCallRecord,
} from "../../../../src/core";

const session = { id: "s", title: "Trip", modelId: null, tags: [], archived: false, pinned: false,
  createdAtMs: 1, updatedAtMs: 1, modelParameters: {} };
const base = { messageId: "reply", toolName: "fare", args: { city: "Oslo" } };
const finished: ToolCallRecord[] = [
  { ...base, id: "ok", status: "output-available", output: { price: 5 }, startedAtMs: 1, durationMs: 2 },
  { ...base, id: "bad", status: "output-error", error: { code: "X", message: "No fare", recoverable: true } },
  { ...base, id: "no", status: "denied", requiresApproval: true, reason: "Too much" },
  { ...base, id: "stop", status: "cancelled" },
  { ...base, id: "ready", status: "input-available" },
];
function reply(calls: readonly ToolCallRecord[], sessionId = "s", id = "reply"): CanonicalMessage {
  return { id, sessionId, parentId: null, role: "assistant", createdAtMs: 1,
    parts: calls.map(({ id: toolCallId }): MessagePart => ({ type: "tool-call", id: toolCallId, toolCallId })) };
}
const records = (calls: readonly ToolCallRecord[]) => Object.fromEntries(calls.map(call => [call.id, call]));

test("a saved message carries its settled tool calls and the store reads them back", async () => {
  const message = reply(finished);
  const saved = withToolCalls(message, records(finished));
  expect(message).toEqual(reply(finished));
  const adapter = createMemorySessionAdapter();
  const row = await adapter.create(session, "a");
  await adapter.appendMessages(row.id, [{ ...saved, sessionId: row.id }]);
  const snapshot = await adapter.get(row.id);
  if (!snapshot) throw new Error("Expected a saved chat");
  const store = createOmniChatStore({ instanceId: "a" });
  store.dispatch({ type: "session/load", snapshot });
  expect(Object.values(store.getState().toolCallsById)).toEqual(finished.map(call => ({ ...call, id: "reply:" + call.id })));
  expect(store.getState().pendingInterrupts).toEqual([]);
  // One copy in memory. Saving adds the call again.
  expect(store.getState().messagesById.reply?.parts).toEqual(finished.map(({ id }) =>
    ({ type: "tool-call", id, toolCallId: "reply:" + id })));
  store.dispatch({ type: "session/load", snapshot });
  expect(Object.keys(store.getState().toolCallsById)).toHaveLength(finished.length);
});

test("calls that never settled are saved as a bare reference", () => {
  const open: ToolCallRecord[] = [
    { id: "text", messageId: "reply", toolName: "fare", status: "input-streaming", argsText: "{" },
    { ...base, id: "ask", status: "awaiting-approval", requiresApproval: true },
    { ...base, id: "run", status: "executing", startedAtMs: 1 },
  ];
  expect(withToolCalls(reply(open), records(open))).toEqual(reply(open));
  expect(withToolCalls(reply(finished), {})).toEqual(reply(finished));
});

test("calls with the same ID stay apart, also when a new reply repeats one", () => {
  const store = createOmniChatStore({ instanceId: "a" });
  const [call] = finished;
  if (!call) throw new Error("Expected a call");
  const load = (sessionId: string, id: string, output: string) => {
    const record: ToolCallRecord = { ...base, id: call.id, messageId: id, status: "output-available", output };
    store.dispatch({ type: "session/load", snapshot: { session: { ...session, id: sessionId },
      messages: [withToolCalls(reply([call], sessionId, id), { [call.id]: record })] } });
  };
  load("s", "first", "Oslo");
  load("t", "second", "Rome");
  const { messagesById, toolCallsById } = store.getState();
  const outputs = ["first", "second"].map(id => messagesById[id]?.parts.map(part =>
    part.type === "tool-call" && toolCallsById[part.toolCallId]));
  expect(outputs).toMatchObject([[{ output: "Oslo", messageId: "first" }], [{ output: "Rome", messageId: "second" }]]);
  store.dispatch({ type: "message/append", message: { ...reply([], "t", "third"), parentId: "second" } });
  store.dispatch({ type: "tool/start", messageId: "third", toolCallId: call.id, toolName: "fare" });
  expect(store.getState().toolCallsById[call.id]).toMatchObject({ messageId: "third", status: "input-streaming" });
});

test("reloading an evicted chat restores its calls once", async () => {
  const store = createOmniChatStore({ instanceId: "a", rehydrate: id =>
    Promise.resolve({ messages: [withToolCalls(reply(finished, id, "m-" + id), records(finished))] }) });
  const ids = ["a", "b", "c", "d", "e", "f"];
  for (const id of ids) {
    store.dispatch({ type: "session/upsert", session: { ...session, id } });
    store.dispatch({ type: "message/append", message: reply(finished, id, "m-" + id) });
  }
  expect(store.getState().toolCallsById).toEqual({});
  expect(store.getState().messagesById["m-b"]?.parts).toEqual([]);
  await store.selectSession("b");
  const { toolCallsById, messagesById } = store.getState();
  expect(messagesById["m-b"]?.parts).toHaveLength(finished.length);
  const live = toolCallsById["m-b:ok"];
  expect(live).toMatchObject({ messageId: "m-b", output: { price: 5 } });
  for (const id of ["c", "d", "e", "f", "a"]) await store.selectSession(id);
  expect(store.getState().messagesById["m-b"]?.parts).toEqual([]);
  await store.selectSession("b");
  expect(store.getState().toolCallsById["m-b:ok"]).toBe(live);
});

test.each([
  ["text", "call"], ["name", { ...finished[0], toolName: " " }], ["state", { ...finished[0], status: "executing" }],
  ["arguments", { ...finished[0], args: [] }], ["result", { ...base, id: "ok", status: "output-available" }],
  ["error", { ...base, id: "ok", status: "output-error", error: { code: 1 } }],
])("a saved call with an invalid %s is refused", async (_, call) => {
  const messages = [{ ...reply([]), parts: [{ type: "tool-call", id: "ok", toolCallId: "ok", call }] }];
  const fetch = () => Promise.resolve(Response.json({ session, messages }));
  await expect(createApiSessionAdapter({ baseUrl: "/s", fetch }).get("s")).rejects.toThrow("Invalid session API response");
});
