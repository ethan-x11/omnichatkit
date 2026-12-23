import { act, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { OmniChatProvider, useChatStore, useModelSelection, useOmniChat, useSessions } from "../../../src";
import { basicCatalogId } from "../../../src/a2ui";
import { createOmniChatStore, type ModelDefinition, type TransportAdapter } from "../../../src/core";

const transport: TransportAdapter = {
  protocol: "custom",
  send() { throw new Error("Unexpected send"); },
};
const model: ModelDefinition = {
  id: "demo", displayName: "Demo", provider: "test", modalities: ["text"], contextWindowTokens: 8000,
  defaultParameters: { temperature: 0.3 },
  capabilities: { toolCalling: true, reasoning: false, structuredOutputs: false, a2uiCatalogIds: [basicCatalogId] },
};

function setup(id = "one", adapter = transport) {
  const store = createOmniChatStore({ instanceId: id, models: [model] });
  for (const sessionId of ["a", "b"]) {
    store.dispatch({ type: "session/upsert", session: { id: sessionId, title: id + sessionId, createdAtMs: 1,
      updatedAtMs: 1, tags: [], pinned: false, archived: false, modelId: null, modelParameters: {} } });
  }
  store.dispatch({ type: "message/append", message: { id: "prompt", role: "user", sessionId: "a",
    createdAtMs: 1, parentId: null, parts: [{ id: "question", type: "text", text: "Hi", isStreaming: false }] } });
  store.dispatch({ type: "message/append", message: { id: "reply", role: "assistant", sessionId: "a",
    createdAtMs: 2, parentId: "prompt", parts: [
      { id: "intro", type: "text", text: "Hello", isStreaming: false },
      { id: "live", type: "text", text: "", isStreaming: true },
    ] } });
  function wrapper({ children }: { children: ReactNode }) {
    return <OmniChatProvider store={store} config={{ transport: adapter }}>{children}</OmniChatProvider>;
  }
  return { store, wrapper };
}

test("only the active part renders on deltas, including selectors returning fresh records and arrays", () => {
  const { store, wrapper } = setup();
  const renders = { prompt: 0, intro: 0, live: 0, sessions: 0, model: 0, runtime: 0, surface: 0 };
  function Prompt() {
    renders.prompt++;
    const [message] = useChatStore(state => [state.messagesById.prompt]);
    return message?.id;
  }
  function Part({ index }: { index: 0 | 1 }) {
    const { part } = useChatStore(state => ({ part: state.messagesById.reply?.parts[index] }));
    renders[index ? "live" : "intro"]++;
    return <span>{part?.type === "text" && part.text}</span>;
  }
  function Sessions() { useSessions(); renders.sessions++; return null; }
  function Model() { useModelSelection(); renders.model++; return null; }
  function Runtime() { useOmniChat(); renders.runtime++; return null; }
  function Surface() { useChatStore(state => state.a2ui); renders.surface++; return null; }
  store.dispatch({ type: "stream/start", messageId: "reply", abortControllerId: "run" });
  render(<><Prompt /><Part index={0} /><Part index={1} /><Sessions /><Model /><Runtime /><Surface /></>, { wrapper });
  for (const delta of ["a", "b", "c"]) {
    act(() => { store.dispatch({ type: "stream/text", abortControllerId: "run", partId: "live", delta }); });
  }
  expect(screen.getByText("abc")).toBeTruthy();
  expect(renders).toEqual({ prompt: 1, intro: 1, live: 4, sessions: 1, model: 1, runtime: 1, surface: 1 });
});

test("selectors update with props and external store replacements, including server snapshots", () => {
  const { store } = setup();
  const other = setup("two").store;
  function Title({ id }: { id: string }) {
    return useChatStore(state => state.sessionsById[id]?.title);
  }
  const tree = (source: typeof store, id: string) =>
    <OmniChatProvider config={{ transport }} store={source}><Title id={id} /></OmniChatProvider>;
  expect(renderToStaticMarkup(tree(store, "a"))).toContain("onea");
  const view = render(tree(store, "a"));
  view.rerender(tree(store, "b"));
  expect(screen.getByText("oneb")).toBeTruthy();
  view.rerender(tree(other, "b"));
  expect(screen.getByText("twob")).toBeTruthy();
});

test("session navigation restores model parameters and switches use negotiated capabilities", async () => {
  const negotiateCapabilities = vi.fn<NonNullable<TransportAdapter["negotiateCapabilities"]>>()
    .mockResolvedValue({ "1.0": { supportedCatalogIds: [] }, toolCalling: false });
  const { store, wrapper } = setup("one", { ...transport, negotiateCapabilities });
  const { result } = renderHook(() => ({ chat: useOmniChat(), sessions: useSessions(), model: useModelSelection() }), { wrapper });
  expect(result.current.chat.store).toBe(store);
  expect(result.current.sessions.sessions.map(session => session.id)).toEqual(["a", "b"]);
  expect(result.current.model.models[0]?.id).toBe("demo");
  await act(async () => { expect(await result.current.model.switchModel("demo")).toBe("applied"); });
  expect(negotiateCapabilities).toHaveBeenCalledWith({ "1.0": { supportedCatalogIds: [basicCatalogId] } }, "demo");
  expect(result.current.model.effective).toEqual({ a2uiCatalogIds: [], toolCalling: false });
  expect(result.current.model.activeModel?.displayName).toBe("Demo");
  act(() => { result.current.model.setParameters({ temperature: 0.7 }); });
  await act(() => result.current.sessions.selectSession("b"));
  expect(result.current.sessions.activeSession?.id).toBe("b");
  expect(result.current.model.activeModel).toBeNull();
  await act(() => result.current.sessions.selectSession("a"));
  expect(result.current.model.parameters.temperature).toBe(0.7);
  await act(async () => { await expect(result.current.sessions.selectSession("missing")).rejects.toThrow(); });
  expect(result.current.sessions.activeSessionId).toBe("a");
});

test("model switches require confirmation or wait for the next turn", async () => {
  const { store, wrapper } = setup();
  const { result } = renderHook(() => ({ immediate: useModelSelection(), deferred: useModelSelection({ switchPolicy: "next-turn" }) }), { wrapper });
  act(() => { store.dispatch({ type: "stream/start", messageId: "reply", abortControllerId: "run" }); });
  await expect(result.current.immediate.switchModel("demo")).resolves.toBe("confirmation-required");
  let pending!: Promise<string>;
  act(() => { pending = result.current.deferred.switchModel("demo"); });
  expect(result.current.immediate.negotiating).toBe(true);
  await act(async () => {
    store.dispatch({ type: "stream/finish", abortControllerId: "run" });
    expect(await pending).toBe("applied");
  });
  expect(result.current.immediate.activeModelId).toBe("demo");
  expect(store.getState().modelSwitches).toHaveLength(1);
});

test("headless hooks require a provider", () => {
  expect(() => renderHook(() => useChatStore(state => state.instanceId))).toThrow(/OmniChatProvider/);
});
