import { describe, expect, test, vi } from "vitest";
import {
  createOmniChatStore, reduceOmniChatState,
  type CanonicalMessage, type ModelDefinition, type SessionRecord,
} from "../../../../src/core";

function session(id = "s"): SessionRecord {
  return {
    id, title: id, createdAtMs: 1, updatedAtMs: 1, pinned: false, archived: false, tags: [],
    modelId: null, modelParameters: {},
  };
}

function message(id = "reply", parentId: string | null = null): CanonicalMessage {
  return {
    id, sessionId: "s", parentId, role: "assistant", createdAtMs: 2,
    parts: [{ id: "text", type: "text", text: "", isStreaming: true }],
  };
}

const model: ModelDefinition = {
  id: "fast", provider: "local", displayName: "Fast", contextWindowTokens: 8192,
  modalities: ["text"], defaultParameters: { temperature: 0.5 },
  tier: { latency: "fast", cost: "low" },
  capabilities: { reasoning: false, toolCalling: true, structuredOutputs: true, a2uiCatalogIds: [] },
};

function withSession() {
  const store = createOmniChatStore({ instanceId: "chat", models: [model] });
  store.dispatch({ type: "session/upsert", session: session() });
  return store;
}

const start = { type: "stream/start", messageId: "reply", abortControllerId: "run" } as const;
const delta = { type: "stream/text", abortControllerId: "run", partId: "text", delta: "Hi" } as const;
const finish = { type: "stream/finish", abortControllerId: "run" } as const;

test("concurrent stores isolate snapshots, input records and subscriptions even with matching IDs", async () => {
  const config = { instanceId: "same", models: [model] };
  const a = createOmniChatStore(config);
  const b = createOmniChatStore(config);
  const sharedSession = session();
  const reply = message();
  const listener = vi.fn();
  const unsubscribe = a.subscribe(listener);
  await Promise.all([a, b].map(async store => {
    store.dispatch({ type: "session/upsert", session: sharedSession });
    await Promise.resolve();
    store.dispatch({ type: "message/append", message: reply });
    store.dispatch(start);
  }));
  expect(listener).toHaveBeenCalledTimes(3);
  expect(a.getState()).toEqual(b.getState());
  expect(a.getState().models.registry.fast).not.toBe(b.getState().models.registry.fast);
  expect(a.getState().a2ui).not.toBe(b.getState().a2ui);
  expect(a.getState().pendingInterrupts).not.toBe(b.getState().pendingInterrupts);
  sharedSession.tags.push("changed");
  reply.parts.length = 0;
  const before = b.getState();
  const previous = a.getState();
  a.dispatch(delta);
  expect(b.getState()).toBe(before);
  expect(before.sessionsById.s?.tags).toEqual([]);
  expect(before.messagesById.reply?.parts).toEqual(message().parts);
  expect(listener).toHaveBeenLastCalledWith(a.getState(), previous);
  unsubscribe();
  a.dispatch(finish);
  b.dispatch({ ...delta, delta: "Other" });
  expect(listener).toHaveBeenCalledTimes(4);
  expect(a.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "Hi", isStreaming: false });
  expect(b.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "Other", isStreaming: true });
  expect(a.getInitialState().sessionOrder).toEqual([]);
});

test("a model switch publishes the session, capabilities and audit marker in one snapshot", () => {
  const { dispatch, getState, subscribe } = withSession();
  dispatch({ type: "message/append", message: message() });
  dispatch({ type: "model/negotiating", negotiating: true });
  expect(() => { dispatch(start); }).toThrow(/pending/);
  expect(() => { dispatch({ type: "model/parameters", parameters: {} }); }).toThrow(/pending/);
  expect(() => { dispatch({ type: "model/select", modelId: "fast" }); }).toThrow(/pending/);
  const changed = vi.fn();
  const unsubscribe = subscribe(changed);
  const effective = { toolCalling: true, a2uiCatalogIds: [] };
  dispatch({ type: "model/switch", modelId: "fast", timestamp: 3, effective });
  unsubscribe();
  expect(changed).toHaveBeenCalledOnce();
  expect(getState()).toMatchObject({
    models: { activeModelId: "fast", negotiating: false, effective },
    sessionsById: { s: { modelId: "fast", modelParameters: model.defaultParameters } },
    modelSwitches: [{ type: "model-switch", afterMessageId: "reply", from: null, to: "fast" }],
  });
  dispatch({ type: "session/upsert", session: session() });
  expect(getState().models.effective).toBeUndefined();
});

test("session selection restores model settings without touching message history", () => {
  const store = withSession();
  const { dispatch, getState } = store;
  dispatch({ type: "message/append", message: message() });
  const history = getState().messagesById;
  dispatch({ type: "model/select", modelId: "fast" });
  expect(getState().models.parameters).toEqual({ temperature: 0.5 });
  dispatch({ type: "model/parameters", parameters: { topP: 0.8 } });
  dispatch({ type: "model/negotiating", negotiating: true });
  expect(getState().models.negotiating).toBe(true);
  dispatch({ type: "session/upsert", session: session("other") });
  dispatch({ type: "session/select", sessionId: "other" });
  expect(getState().models).toMatchObject({ activeModelId: null, parameters: {}, negotiating: false });
  dispatch({ type: "session/upsert", session: { ...session("other"), title: "Renamed" } });
  expect(getState().sessionsById.other?.title).toBe("Renamed");
  expect(getState().sessionOrder).toEqual(["s", "other"]);
  dispatch({ type: "session/select", sessionId: "s" });
  expect(getState().models).toMatchObject({ activeModelId: "fast", parameters: { temperature: 0.5, topP: 0.8 } });
  expect(getState().messagesById).toBe(history);
  const snapshot = getState();
  dispatch({ type: "session/select", sessionId: "s" });
  expect(getState()).toBe(snapshot);
  dispatch({ type: "model/select", modelId: null });
  expect(getState().sessionsById.s?.modelId).toBeNull();
  dispatch({ type: "session/upsert", session: { ...session(), modelParameters: { temperature: 0 } } });
  expect(getState().models.parameters).toEqual({ temperature: 0 });
  dispatch({ type: "session/select", sessionId: null });
  expect(getState().activeSessionId).toBeNull();
});

test("a title update during streaming preserves the run and model settings", () => {
  const { dispatch, getState } = withSession();
  dispatch({ type: "message/append", message: message() });
  dispatch(start);
  const before = getState();
  dispatch({ type: "session/upsert", session: { ...session(), title: "New title" } });
  expect(getState().sessionsById.s?.title).toBe("New title");
  expect(getState().stream).toBe(before.stream);
  expect(getState().models).toBe(before.models);
  expect(() => {
    dispatch({ type: "session/upsert", session: { ...session(), modelId: "fast" } });
  }).toThrow();
});

test("part updates copy only the changed message and keep the reducer deterministic", () => {
  const { dispatch, getState } = withSession();
  dispatch({ type: "message/append", message: { ...message("prompt"), role: "user", parts: [] } });
  dispatch({ type: "message/append", message: message("reply", "prompt") });
  dispatch({ type: "part/upsert", messageId: "reply", part: { type: "tool-call", id: "tool", toolCallId: "t" } });
  dispatch(start);
  const before = getState();
  expect(before.threadIndex.s).toEqual(["prompt", "reply"]);
  expect(before.branchGraph.prompt).toEqual(["reply"]);
  const expected = reduceOmniChatState(before, delta);
  dispatch(delta);
  const after = getState();
  expect(after).toEqual(expected);
  expect(before.messagesById.reply?.parts[0]).toMatchObject({ text: "" });
  expect(after.messagesById.reply?.parts[0]).toMatchObject({ text: "Hi" });
  expect(after.messagesById.reply?.parts[1]).toBe(before.messagesById.reply?.parts[1]);
  expect(after.messagesById.prompt).toBe(before.messagesById.prompt);
  expect(after.threadIndex).toBe(before.threadIndex);
  expect(after.sessionsById).toBe(before.sessionsById);
  expect(after.a2ui).toBe(before.a2ui);
  dispatch({ type: "part/upsert", messageId: "reply", part: { type: "tool-call", id: "tool", toolCallId: "new" } });
  expect(getState().messagesById.reply?.parts).toHaveLength(2);
  expect(getState().messagesById.reply?.parts[1]).toMatchObject({ toolCallId: "new" });
});

test("stream completion retains partial text, clears handles and ignores late events", () => {
  const { dispatch, getState } = withSession();
  dispatch({ type: "message/append", message: message() });
  dispatch(start);
  expect(getState().stream.status).toBe("connecting");
  dispatch(delta);
  expect(getState().stream.status).toBe("streaming");
  dispatch({ type: "stream/status", abortControllerId: "run", status: "reconnecting" });
  expect(getState().stream.status).toBe("reconnecting");
  dispatch({ type: "stream/status", abortControllerId: "run", status: "streaming" });
  dispatch(delta);
  const error = { code: "NETWORK", message: "Offline", recoverable: true };
  dispatch({ ...finish, error });
  expect(getState().stream).toEqual({ status: "error", activeMessageId: null, abortControllerId: null, lastError: error });
  expect(getState().messagesById.reply?.parts[0]).toMatchObject({ text: "HiHi", isStreaming: false });
  dispatch({ ...start, abortControllerId: "next" });
  const before = getState();
  dispatch(finish);
  dispatch(delta);
  expect(getState()).toBe(before);
  dispatch({ ...finish, abortControllerId: "next" });
  expect(getState().stream).toMatchObject({ status: "idle", lastError: null });
});

describe("invalid transitions do not publish partial updates", () => {
  test("invalid configuration and missing records", () => {
    expect(() => createOmniChatStore({ instanceId: " " })).toThrow();
    expect(() => createOmniChatStore({ instanceId: "x", models: [model, model] })).toThrow();
    const { dispatch, getState } = createOmniChatStore({ instanceId: "x" });
    const initial = getState();
    // @ts-expect-error Untyped consumers can dispatch unknown actions.
    expect(() => { dispatch({ type: "invalid" }); }).toThrow();
    expect(() => { dispatch({ type: "session/upsert", session: session("") }); }).toThrow();
    expect(() => { dispatch({ type: "model/parameters", parameters: {} }); }).toThrow();
    expect(() => { dispatch({ type: "session/select", sessionId: "constructor" }); }).toThrow();
    expect(() => { dispatch({ type: "message/append", message: message() }); }).toThrow();
    expect(() => { dispatch(start); }).toThrow();
    expect(getState()).toBe(initial);
  });

  test("unknown models, invalid parents and duplicate IDs", () => {
    const { dispatch, getState } = withSession();
    const reply = message();
    const initial = getState();
    expect(() => { dispatch({ type: "model/select", modelId: "__proto__" }); }).toThrow();
    expect(() => { dispatch({ type: "message/append", message: message("reply", "other") }); }).toThrow();
    expect(() => { dispatch({ type: "message/append", message: { ...reply, parts: [...reply.parts, ...reply.parts] } }); }).toThrow();
    expect(getState()).toBe(initial);
    dispatch({ type: "message/append", message: reply });
    const before = getState();
    expect(() => { dispatch({ ...start, abortControllerId: "" }); }).toThrow();
    expect(() => {
      dispatch({ type: "part/upsert", messageId: "reply", part: { type: "tool-call", id: "", toolCallId: "t" } });
    }).toThrow();
    expect(() => { dispatch({ type: "message/append", message: reply }); }).toThrow();
    expect(() => { dispatch({ type: "part/upsert", messageId: "reply", part: { type: "tool-call", id: "text", toolCallId: "t" } }); }).toThrow();
    expect(getState()).toBe(before);
  });

  test("conflicting stream ownership and missing text parts", () => {
    const { dispatch, getState } = withSession();
    dispatch({ type: "session/upsert", session: session("other") });
    dispatch({ type: "message/append", message: message() });
    dispatch({ type: "session/select", sessionId: "other" });
    expect(() => { dispatch(start); }).toThrow();
    dispatch({ type: "session/select", sessionId: "s" });
    dispatch(start);
    const before = getState();
    expect(() => { dispatch(start); }).toThrow();
    expect(() => { dispatch({ type: "session/select", sessionId: "other" }); }).toThrow();
    expect(() => { dispatch({ type: "model/select", modelId: "fast" }); }).toThrow();
    expect(() => { dispatch({ ...delta, partId: "missing" }); }).toThrow();
    expect(getState()).toBe(before);
  });
});
