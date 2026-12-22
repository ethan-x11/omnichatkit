import { expect, test } from "vitest";
import {
  createOmniChatStore, editMessage, getActiveThread, getSiblingInfo, regenerateFrom, switchBranch,
  type BranchDraft, type OmniChatState,
} from "../../../../src/core";

function session(id: string) {
  return {
    id, title: id, createdAtMs: 0, updatedAtMs: 0, pinned: false, archived: false, tags: [],
    modelId: null, modelParameters: {},
  };
}

function draft(id: string): BranchDraft {
  return { id, createdAtMs: 1, parts: [{ id: "text", type: "text", text: id, isStreaming: false }] };
}

function conversation() {
  const store = createOmniChatStore({ instanceId: "chat" });
  store.dispatch({ type: "session/upsert", session: session("s") });
  let parentId: string | null = null;
  for (const id of ["prompt", "answer", "follow-up", "last"]) {
    const role = id === "prompt" || id === "follow-up" ? "user" : "assistant";
    store.dispatch({ type: "message/append", message: { ...draft(id), sessionId: "s", role, parentId } });
    parentId = id;
  }
  return store;
}

function ids(state: OmniChatState) {
  return getActiveThread(state).map(message => message.id);
}

test("an edit forks the visible prefix without changing the original conversation", () => {
  const store = conversation();
  const original = store.getState();
  const snapshot = structuredClone(original);
  const replacement = draft("edited");
  store.dispatch({ type: "message/edit", messageId: "follow-up", draft: replacement });
  replacement.parts.splice(0);
  const edited = store.getState();
  expect(ids(edited)).toEqual(["prompt", "answer", "edited"]);
  expect(edited.messagesById.edited).toEqual({
    ...draft("edited"), parentId: "answer", role: "user", sessionId: "s",
  });
  expect(edited.branchGraph.answer).toEqual(["follow-up", "edited"]);
  expect(edited.messagesById.last).toBe(original.messagesById.last);
  expect(edited.branchGraph.prompt).toBe(original.branchGraph.prompt);
  store.dispatch({ type: "branch/switch", messageId: "follow-up" });
  expect(ids(store.getState())).toEqual(ids(original));
  expect(store.getState().branchGraph).toBe(edited.branchGraph);
  expect(original).toEqual(snapshot);
});

test("regeneration preserves insertion order and restores the selected subtree after a root edit", () => {
  const store = conversation();
  store.dispatch({ type: "message/regenerate", messageId: "answer", draft: draft("second") });
  const second = store.getState();
  const third = regenerateFrom(second, "second", { ...draft("third"), modelId: "local" });
  expect(third.messagesById.third).toMatchObject({ modelId: "local", role: "assistant", parentId: "prompt" });
  expect(ids(third)).toEqual(["prompt", "third"]);
  expect(getSiblingInfo(third, "second")).toEqual({
    index: 1, count: 3, previousId: "answer", nextId: "third",
  });
  expect(getSiblingInfo(third, "third").nextId).toBeNull();
  expect(getSiblingInfo(third, "answer").previousId).toBeNull();
  const first = switchBranch(third, "answer");
  expect(switchBranch(first, "answer")).toBe(first);
  const edited = editMessage(first, "prompt", draft("new"));
  expect(ids(edited)).toEqual(["new"]);
  expect(ids(switchBranch(edited, "prompt"))).toEqual(["prompt", "answer", "follow-up", "last"]);
  expect(ids(switchBranch(first, "second"))).toEqual(["prompt", "second"]);
  expect(second.branchGraph.prompt).toEqual(["answer", "second"]);
});

test("root siblings keep insertion order across sessions, numeric IDs and prototype keys", () => {
  const store = conversation();
  store.dispatch({ type: "session/upsert", session: session("__proto__") });
  store.dispatch({ type: "session/select", sessionId: "__proto__" });
  store.dispatch({
    type: "message/append",
    message: { ...draft("10"), role: "user", parentId: null, sessionId: "__proto__" },
  });
  const state = store.getState();
  expect(getSiblingInfo(state, "10").count).toBe(1);
  const edited = editMessage(editMessage(state, "10", draft("2")), "2", draft("constructor"));
  expect(getSiblingInfo(edited, "2")).toEqual({ index: 1, count: 3, previousId: "10", nextId: "constructor" });
  expect(getSiblingInfo(edited, "prompt").count).toBe(1);
  expect(getActiveThread(edited, "s")).toEqual(getActiveThread(state, "s"));
  expect(ids(switchBranch(edited, "10"))).toEqual(["10"]);
  expect(() => switchBranch(edited, "prompt")).toThrow(/active session/);
  expect(() => editMessage(edited, "prompt", draft("other"))).toThrow(/active session/);
  expect(getActiveThread(store.getInitialState())).toEqual([]);
  expect(() => getActiveThread(state, "missing")).toThrow(/session/);
});

test("invalid forks and off-path targets leave the current thread intact", () => {
  const state = conversation().getState();
  expect(() => editMessage(state, "answer", draft("a"))).toThrow(/user/);
  expect(() => regenerateFrom(state, "prompt", draft("b"))).toThrow(/assistant/);
  expect(() => regenerateFrom(state, "answer", draft("last"))).toThrow(/duplicate/);
  expect(() => switchBranch(state, "constructor")).toThrow(/message/);
  expect(() => getSiblingInfo(state, "unknown")).toThrow(/message/);
  const fork = regenerateFrom(state, "answer", draft("alternative"));
  expect(() => editMessage(fork, "follow-up", draft("a"))).toThrow(/active thread/);
  expect(() => switchBranch(fork, "last")).toThrow(/active thread/);
  const broken = { ...fork, branchGraph: { ...fork.branchGraph, answer: ["answer"] } };
  expect(() => switchBranch(broken, "answer")).toThrow(/Invalid branch graph/);
  expect(ids(fork)).toEqual(["prompt", "alternative"]);
});

test("streamed text goes to the new reply and a pending run blocks navigation and forks", () => {
  const store = conversation();
  store.dispatch({ type: "message/regenerate", messageId: "answer", draft: {
    ...draft("fresh"), parts: [{ id: "t", type: "text", text: "", isStreaming: true }],
  } });
  store.dispatch({ type: "stream/start", messageId: "fresh", abortControllerId: "run" });
  const running = store.getState();
  expect(() => switchBranch(running, "answer")).toThrow(/stream/);
  expect(() => regenerateFrom(running, "fresh", draft("a"))).toThrow(/stream/);
  expect(() => editMessage(running, "prompt", draft("b"))).toThrow(/stream/);
  store.dispatch({ type: "stream/text", abortControllerId: "run", partId: "t", delta: "Hello" });
  store.dispatch({ type: "stream/finish", abortControllerId: "run" });
  expect(store.getState().messagesById.fresh?.parts[0]).toMatchObject({ text: "Hello", isStreaming: false });
  expect(store.getState().messagesById.answer?.parts).toEqual(draft("answer").parts);
});
