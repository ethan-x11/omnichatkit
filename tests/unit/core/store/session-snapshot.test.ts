import { expect, test } from "vitest";
import { createOmniChatStore, getActiveThread, type CanonicalMessage } from "../../../../src/core";

const session = { id: "rail", title: "Trains", modelId: null, tags: [], archived: false, pinned: false,
  createdAtMs: 1, updatedAtMs: 1, modelParameters: {} };
function message(id: string, parentId: string | null = null): CanonicalMessage {
  return { sessionId: "rail", id, parentId, createdAtMs: 1, role: parentId ? "assistant" : "user",
    parts: [{ id: "body", type: "text", text: id, isStreaming: false }] };
}

test("reopening an unordered conversation selects the most recently saved branch", () => {
  const { dispatch, getState } = createOmniChatStore({ instanceId: "branches" });
  dispatch({ type: "session/load", snapshot: { session, messages: [
    message("original", "root"), { ...message("edited", "root"), createdAtMs: 2 }, message("root"),
  ] } });
  expect(getActiveThread(getState()).map(m => m.id)).toEqual(["root", "edited"]);
  expect(getState().branchGraph.root).toEqual(["original", "edited"]);
});

test("load accepts unordered branches, replaces an existing thread and removes only the chosen session", () => {
  const store = createOmniChatStore({ instanceId: "test", models: [{
    id: "guide", displayName: "Guide", provider: "local", modalities: ["text"], contextWindowTokens: 1024,
    capabilities: { reasoning: false, toolCalling: false, a2uiCatalogIds: [], structuredOutputs: false },
  }] });
  const { dispatch, getState } = store;
  dispatch({ type: "session/upsert", session: { ...session, id: "other" } });
  dispatch({ type: "message/append", message: { ...message("kept"), sessionId: "other" } });
  dispatch({ type: "session/load", snapshot: { session, messages: [
    message("a", "root"), message("b", "root"), message("root"), message("other-root"),
  ] } });
  expect(getActiveThread(getState()).map(m => m.id)).toEqual(["root", "a"]);
  dispatch({ type: "branch/switch", messageId: "b" });
  expect(getActiveThread(getState()).map(m => m.id)).toEqual(["root", "b"]);
  dispatch({ type: "model/switch", modelId: "guide", effective: { toolCalling: false, a2uiCatalogIds: [] }, timestamp: 1 });
  dispatch({ type: "tool/start", messageId: "b", toolCallId: "tool", toolName: "fare", requiresApproval: true });
  dispatch({ type: "tool/transition", toolCallId: "tool", event: { type: "input-end", input: {} } });
  dispatch({ type: "tool/transition", toolCallId: "tool", event: { type: "request-approval", atMs: 1 } });
  dispatch({ type: "session/load", snapshot: { session, messages: [message("fresh")] } });
  expect(getState().toolCallsById).toEqual({});
  expect(getState().pendingInterrupts).toEqual([]);
  expect(getState().modelSwitches).toEqual([]);
  expect(getState().branchGraph).toEqual({ kept: [], fresh: [] });
  dispatch({ type: "session/load", snapshot: { session, messages: [] } });
  expect(getActiveThread(getState())).toEqual([]);
  dispatch({ type: "message/append", message: { ...message("other-answer", "kept"), sessionId: "other" } });
  dispatch({ type: "session/select", sessionId: "other" });
  dispatch({ type: "tool/start", messageId: "other-answer", toolCallId: "other-call", toolName: "weather" });
  dispatch({ type: "session/select", sessionId: "rail" });
  dispatch({ type: "session/remove", sessionId: "rail" });
  expect(getState().toolCallsById["other-call"]).toBeDefined();
  expect(getState().activeSessionId).toBeNull();
  expect(getState().sessionOrder).toEqual(["other"]);
  expect(getActiveThread(getState(), "other")[0]?.id).toBe("kept");
  dispatch({ type: "session/remove", sessionId: "missing" });
  dispatch({ type: "session/remove", sessionId: "other" });
  expect(getState().messagesById).toEqual({});
});

test("invalid snapshots never publish a partial replacement or overwrite another session", () => {
  const store = createOmniChatStore({ instanceId: "test" });
  store.dispatch({ type: "session/upsert", session: { ...session, id: "other" } });
  store.dispatch({ type: "message/append", message: { ...message("kept"), sessionId: "other" } });
  store.dispatch({ type: "session/load", snapshot: { session, messages: [message("original")] } });
  const original = store.getState();
  for (const messages of [[message("")], [message("kept")], [message("x"), message("x")],
    [message("x", "gone")], [message("x", "y"), message("y", "x")], [{ ...message("x"), sessionId: "bad" }]]) {
    expect(() => { store.dispatch({ type: "session/load", snapshot: { session, messages } }); }).toThrow();
    expect(store.getState()).toBe(original);
  }
});
