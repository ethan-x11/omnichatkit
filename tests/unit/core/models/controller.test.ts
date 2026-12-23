import { expect, test, vi } from "vitest";
import {
  createModelController, createOmniChatStore, type ModelDefinition, type TransportAdapter,
} from "../../../../src/core";

const basic: ModelDefinition = {
  id: "basic", provider: "sample", contextWindowTokens: 4096, displayName: "Basic", modalities: ["text"],
  capabilities: { toolCalling: false, a2uiCatalogIds: [], reasoning: false, structuredOutputs: false },
};
const pro: ModelDefinition = {
  ...basic, id: "pro", displayName: "Pro", defaultParameters: { temperature: 0.4 },
  capabilities: { ...basic.capabilities, toolCalling: true, a2uiCatalogIds: ["a", "b", "unsupported"] },
};
const rendererCapabilities = { "1.0": { supportedCatalogIds: ["b", "c", "a"] } };

function setup(negotiateCapabilities?: TransportAdapter["negotiateCapabilities"]) {
  const store = createOmniChatStore({ instanceId: "chat", models: [basic, pro] });
  for (const id of ["s", "other"]) store.dispatch({ type: "session/upsert", session: {
    id, title: id, createdAtMs: 0, updatedAtMs: 0, pinned: false, archived: false, tags: [],
    modelId: "basic", modelParameters: { temperature: 0.7 },
  } });
  store.dispatch({ type: "message/append", message: {
    id: "answer", sessionId: "s", role: "assistant", createdAtMs: 0, parentId: null, parts: [], modelId: "basic",
  } });
  const transport: TransportAdapter = {
    protocol: "custom", send() { throw new Error("unexpected turn"); },
    ...(negotiateCapabilities && { negotiateCapabilities }),
  };
  const config = { store, transport, rendererCapabilities, now: () => 10 };
  function stream() {
    let end: () => void;
    const gate = new Promise<void>(resolve => { end = resolve; });
    const handle = store.startStream({ messageId: "answer", async *open() {
      await gate;
      yield { type: "run-finished" };
    } });
    return { done: handle.done, finish: () => { end(); } };
  }
  return { store, config, stream };
}

test("switches atomically with negotiated capabilities, model defaults and session-scoped audit history", async () => {
  const negotiate = vi.fn(() => Promise.resolve({ "1.0": { supportedCatalogIds: ["a", "c"] } }));
  const { store, config } = setup(negotiate);
  const controller = createModelController(config);
  const history = store.getState().messagesById;
  const switching = controller.switchModel("pro");
  expect(store.getState().models.negotiating).toBe(true);
  expect(await switching).toBe("applied");
  expect(negotiate).toHaveBeenCalledWith({ "1.0": { supportedCatalogIds: ["b", "a"] } }, "pro");
  expect(store.getState().models).toMatchObject({
    activeModelId: "pro", effective: { toolCalling: true, a2uiCatalogIds: ["a"] }, negotiating: false,
  });
  expect(store.getState().sessionsById.s).toMatchObject({ modelId: "pro", modelParameters: { temperature: 0.4 } });
  expect(store.getState().modelSwitches).toEqual([
    { type: "model-switch", timestamp: 10, sessionId: "s", from: "basic", to: "pro", afterMessageId: "answer" },
  ]);
  expect(await controller.switchModel("pro")).toBe("unchanged");
  expect(await controller.switchModel("basic")).toBe("applied");
  expect(store.getState().models.effective).toEqual({ toolCalling: false, a2uiCatalogIds: [] });
  expect(store.getState().modelSwitches).toHaveLength(2);
  expect(store.getState().messagesById).toBe(history);
  await store.selectSession("other");
  expect(store.getState().modelSwitches).toHaveLength(2);
  expect(store.getState().models.parameters.temperature).toBe(0.7);
  expect(await controller.switchModel("pro")).toBe("applied");
  expect(store.getState().modelSwitches.at(-1)?.afterMessageId).toBeNull();
});

test("immediate switch requires explicit confirmation before stopping the live stream", async () => {
  const { config, store, stream } = setup();
  const controller = createModelController({ ...config, toolCalling: false, switchPolicy: "immediate" });
  const run = stream();
  expect(await controller.switchModel("pro")).toBe("confirmation-required");
  expect(store.getState().stream.activeMessageId).toBe("answer");
  expect(await controller.switchModel("pro", { confirmAbort: true })).toBe("applied");
  expect(await run.done).toBe("stopped");
  expect(store.getState().models.effective).toEqual({ a2uiCatalogIds: ["b", "a"], toolCalling: false });
  run.finish();
});

test("next-turn waits for the current stream and blocks races until capabilities settle", async () => {
  const negotiate = vi.fn(() => Promise.resolve(null));
  const { store, config, stream } = setup(negotiate);
  const controller = createModelController({ ...config, switchPolicy: "next-turn" });
  const run = stream();
  const switchResult = controller.switchModel("pro");
  expect(negotiate).not.toHaveBeenCalled();
  expect(store.getState().models.activeModelId).toBe("basic");
  await expect(controller.switchModel("pro")).rejects.toThrow(/pending/);
  run.finish();
  expect(await run.done).toBe("complete");
  expect(await switchResult).toBe("applied");
  expect(negotiate).toHaveBeenCalledOnce();
  expect(store.getState().models.effective?.a2uiCatalogIds).toEqual(["b", "a"]);
});

test("negotiation errors leave the previous model, parameters and audit unchanged", async () => {
  for (const negotiate of [
    () => Promise.reject(new Error("offline")), () => Promise.resolve({ "1.0": { supportedCatalogIds: [1] } }),
    () => Promise.resolve({ "1.0": false }),
  ]) {
    const { store, config, stream } = setup(negotiate);
    const controller = createModelController(config);
    const pending = controller.switchModel("pro");
    expect(stream).toThrow(/negotiat/i);
    expect(() => { store.dispatch({ type: "model/select", modelId: null }); }).toThrow(/pending/);
    expect(() => { store.dispatch({ type: "model/parameters", parameters: {} }); }).toThrow(/pending/);
    await expect(pending).rejects.toThrow();
    expect(store.getState().models).toMatchObject({ activeModelId: "basic", negotiating: false, parameters: { temperature: 0.7 } });
    expect(store.getState().modelSwitches).toEqual([]);
  }
});

test("the transport can deny tools even without a catalog restriction", async () => {
  const { store, config } = setup(() => Promise.resolve({ "1.0": {}, toolCalling: false }));
  const controller = createModelController({ ...config, now: Date.now });
  expect(await controller.switchModel("pro")).toBe("applied");
  expect(store.getState().models.effective).toEqual({ toolCalling: false, a2uiCatalogIds: ["b", "a"] });
});

test("a server refresh supersedes the switch and clears stale capabilities and pending flags", async () => {
  const { store, config } = setup();
  const switching = createModelController(config).switchModel("pro");
  const session = store.getState().sessionsById.s;
  if (!session) throw new Error("Missing session");
  store.dispatch({ type: "session/upsert", session: { ...session, modelId: null } });
  expect(await switching).toBe("superseded");
  expect(store.getState().models.negotiating).toBe(false);
  expect(store.getState().models.effective).toBeUndefined();
});

test("navigation invalidates pending negotiation and queue even if returning to the same session", async () => {
  for (const queued of [true, false]) {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const { store, config, stream } = setup(async () => { await gate; return null; });
    const run = queued ? stream() : undefined;
    const switching = createModelController({ ...config, switchPolicy: "next-turn" }).switchModel("pro");
    await store.selectSession("other");
    await store.selectSession("s");
    run?.finish();
    release();
    expect(await switching).toBe("superseded");
    expect(store.getState().models.activeModelId).toBe("basic");
    expect(store.getState().models.negotiating).toBe(false);
    expect(store.getState().modelSwitches).toHaveLength(0);
  }
});

test("discovery negotiates before the first turn and preserves the result when the draft becomes a session", async () => {
  const { config, store } = setup();
  await store.selectSession(null);
  const controller = createModelController(config);
  const discovered = { ...pro, id: "local/chat" };
  await expect(controller.switchModel("wrong", { discovered })).rejects.toThrow(/model/);
  expect(await controller.switchModel(discovered.id, { discovered })).toBe("applied");
  store.dispatch({ type: "model/parameters", parameters: { depth: "deep", cache: false } });
  const { models, modelSwitches } = store.getState();
  expect(modelSwitches).toEqual([]);
  expect(models.registry[discovered.id]).toEqual(discovered);
  expect(models.effective).toEqual({ toolCalling: true, a2uiCatalogIds: ["b", "a"] });
  store.dispatch({ type: "session/upsert", session: {
    id: "draft", title: "Travel", tags: [], archived: false, pinned: false, createdAtMs: 0, updatedAtMs: 0,
    modelId: discovered.id, modelParameters: models.parameters,
  } });
  await store.selectSession("draft");
  expect(store.getState().models.parameters).toMatchObject({ depth: "deep", cache: false });
  expect(store.getState().models.effective).toEqual(models.effective);
  expect(await controller.switchModel("basic", { discovered: { ...pro, id: "basic" } })).toBe("applied");
  expect(store.getState().models.registry.basic).toEqual(basic);
});

test("discovery adds a new model and a marker together only after a successful negotiation", async () => {
  const { config, store } = setup(vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(null));
  const controller = createModelController(config);
  const discovered = { ...basic, id: "local/next" };
  await expect(controller.switchModel(discovered.id, { discovered })).rejects.toThrow("offline");
  expect(store.getState().models.registry[discovered.id]).toBeUndefined();
  expect(store.getState().modelSwitches).toHaveLength(0);
  expect(await controller.switchModel(discovered.id, { discovered })).toBe("applied");
  expect(store.getState().modelSwitches).toMatchObject([{ to: discovered.id, afterMessageId: "answer" }]);
});

test("unknown models and missing sessions are rejected before negotiation", async () => {
  const { config, store } = setup();
  const controller = createModelController(config);
  await expect(controller.switchModel("toString")).rejects.toThrow(/model/);
  await store.selectSession(null);
  await expect(controller.switchModel("pro")).rejects.toThrow(/session/);
});

test("a synchronous subscriber can finish the stream or leave the chat when switching begins", async () => {
  for (const leave of [true, false]) {
    const { store, config, stream } = setup();
    const run = stream();
    const unsubscribe = store.subscribe(state => {
      if (!state.models.negotiating) return;
      unsubscribe();
      if (leave) store.dispatch({ type: "session/select", sessionId: "other" });
      else store.stopStream();
    });
    const controller = createModelController({ ...config, switchPolicy: "next-turn" });
    expect(await controller.switchModel("pro")).toBe(leave ? "superseded" : "applied");
    expect(store.getState().models.activeModelId).toBe(leave ? "basic" : "pro");
    run.finish();
  }
});
