import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { MessageList, ModelSelector, OmniChatProvider, type ModelSelectorProps } from "../../../src";
import { createOmniChatStore, type ModelDefinition, type TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

const models: ModelDefinition[] = ["Basic", "Vision"].map((displayName, index) => ({
  displayName, id: displayName.toLowerCase(), provider: index ? "North" : "South", contextWindowTokens: 4096,
  tier: { latency: "fast", cost: "low" }, modalities: index ? ["text", "image"] : ["text"],
  capabilities: { reasoning: !!index, toolCalling: !!index, structuredOutputs: !!index, a2uiCatalogIds: [] },
  defaultParameters: { temperature: 0.5 },
}));

function setup(props: ModelSelectorProps = {}, negotiateCapabilities?: TransportAdapter["negotiateCapabilities"]) {
  const store = createOmniChatStore({ instanceId: "models", models });
  const transport: TransportAdapter = { protocol: "custom", send() { throw new Error("Unexpected turn"); },
    ...(negotiateCapabilities && { negotiateCapabilities }) };
  for (const id of ["a", "b"]) store.dispatch({ type: "session/upsert", session: {
    id, title: id, createdAtMs: 1, updatedAtMs: 1, pinned: false, archived: false, tags: [],
    modelId: "basic", modelParameters: {},
  } });
  store.dispatch({ type: "message/append", message: { id: "reply", sessionId: "a", role: "assistant",
    createdAtMs: 2, parentId: null, parts: [] } });
  render(<OmniChatProvider store={store} config={{ transport }}>
    <ModelSelector {...props} /><MessageList />
  </OmniChatProvider>);
  return store;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const select = () => fireEvent.click(screen.getByRole("option", { name: /Vision/ }));

test("model slots preserve option semantics and expose parameter updates and panel classes", async () => {
  const store = setup({
    components: {
      ModelTrigger: ({ model }) => <>Choose {model?.displayName}</>,
      ModelItem: ({ model, selected }) => <>{model.displayName}{selected && " selected"}</>,
      ParameterControls: ({ disabled, setParameters, className }) =>
        <button className={className} disabled={disabled} onClick={() => { setParameters({ temperature: 0 }); }}>Precise</button>,
    },
    classNames: { modelSelector: "models", modelPanel: "options", modelItem: "option", parameterControls: "params" },
  });
  click("Choose Basic");
  expect(screen.getByRole("option", { name: "Basic selected" }).closest(".models .options .option")).toBeTruthy();
  expect(screen.getByText("Precise").className).toBe("params");
  click("Precise");
  expect(store.getState().models.parameters.temperature).toBe(0);
  select();
  await screen.findByText("Choose Vision");
});

test("filters model metadata, intersects capabilities and renders a session-scoped audit marker", async () => {
  const negotiate = vi.fn(() => Promise.resolve({ "1.0": { supportedCatalogIds: [] }, toolCalling: false }));
  const store = setup({}, negotiate);
  click("Basic");
  expect(screen.getByText(/Unavailable for Basic/).textContent).toContain("attachments");
  expect(screen.getByLabelText<HTMLSelectElement>("Reasoning effort").disabled).toBe(true);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "north" } });
  expect(screen.getAllByRole("option", { name: /North.*fast.*low.*image/ })).toHaveLength(1);
  select();
  await screen.findByText("Switched to Vision");
  expect(negotiate).toHaveBeenCalledTimes(1);
  expect(store.getState().threadIndex.a).toEqual(["reply"]);
  expect(store.getState().modelSwitches).toMatchObject([{ type: "model-switch", from: "basic", to: "vision", afterMessageId: "reply" }]);
  click("Vision");
  expect(screen.getByText(/Unavailable for Vision/).textContent).toContain("tools");
  act(() => { store.dispatch({ type: "session/select", sessionId: "b" }); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.queryByText("Switched to Vision")).toBeNull();
});

test("custom options preserve scalar types, respect bounds and stay scoped to the selected session", () => {
  const store = setup({ extraProperties: [
    { key: "depth", label: "Thinking level", options: [{ label: "Deep", value: "extended" }], showInTrigger: true },
    { key: "cache", label: "Use cache", options: [{ label: "No", value: false }] },
    { key: "temperature", label: "Style", options: [{ label: "Exact", value: 0 }, { label: "Invalid", value: 20 }] },
    { key: "modelId", label: "Routing", options: [{ label: "Override", value: "vision" }] },
    { key: "maxOutputTokens", label: "Too long", options: [{ label: "Oversized", value: 9000 }] },
  ] });
  click("Basic");
  expect(screen.queryByLabelText("Temperature")).toBeNull();
  expect(screen.queryByText("Invalid")).toBeNull();
  expect(screen.queryByText("Routing")).toBeNull();
  expect(screen.queryByText("Too long")).toBeNull();
  for (const name of ["Thinking level", "Use cache", "Style"]) {
    fireEvent.change(screen.getByRole("combobox", { name }), { target: { value: "0" } });
  }
  click("Close");
  expect(store.getState().sessionsById.a?.modelParameters).toEqual({ depth: "extended", cache: false, temperature: 0 });
  expect(screen.getByRole("button", { name: /^Basic\s*Deep$/ })).toBeDefined();
  act(() => { store.dispatch({ type: "session/select", sessionId: "b" }); });
  expect(screen.getByRole("button", { name: "Basic" })).toBeDefined();
  expect(store.getState().models.parameters).toEqual({});
});

test("parameters respect limits, stay per session and survive closing the selector", async () => {
  const store = setup();
  click("Basic");
  select();
  await screen.findByText("Switched to Vision");
  click("Vision");
  const change = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
  change("Temperature", "0");
  change("Top P", "0.82");
  change("Max output tokens", "512");
  change("Reasoning effort", "high");
  change("Temperature", "-1");
  change("Top P", "1.1");
  change("Max output tokens", "4097");
  change("Max output tokens", "1.5");
  click("Close");
  const state = store.getState();
  expect(state.sessionsById.a?.modelParameters).toEqual({ temperature: 0, topP: 0.82, maxOutputTokens: 512, reasoningEffort: "high" });
  expect(state.sessionsById.b?.modelParameters).toEqual({});
  click("Vision");
  expect(screen.getByDisplayValue("512")).toBeDefined();
});

test("switching a live reply requires explicit consent and cancellation leaves it running", async () => {
  const store = setup();
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  act(() => {
    store.startStream({ messageId: "reply", async *open() { await gate; yield { type: "run-finished" }; } });
  });
  try {
    click("Basic");
    select();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(store.getState().stream.activeMessageId).toBe("reply");
    click("Basic");
    select();
    fireEvent.click(await screen.findByRole("button", { name: "Stop and switch" }));
    await screen.findByText("Switched to Vision");
    expect(store.getState().stream.activeMessageId).toBeNull();
  } finally {
    finish();
  }
});

test("a confirmation does not carry over to a new run", async () => {
  const store = setup();
  const start = (id: string) => { store.dispatch({ type: "stream/start", messageId: "reply", abortControllerId: id }); };
  act(() => { start("first"); });
  click("Basic");
  select();
  await screen.findByText("Stop and switch");
  act(() => {
    store.dispatch({ type: "stream/finish", abortControllerId: "first" });
    start("second");
  });
  expect(screen.queryByText("Stop and switch")).toBeNull();
  expect(store.getState().stream.abortControllerId).toBe("second");
});

test("next-turn policy queues the change until the stream finishes", async () => {
  const store = setup({ switchPolicy: "next-turn" });
  act(() => { store.dispatch({ type: "stream/start", messageId: "reply", abortControllerId: "run" }); });
  click("Basic");
  select();
  await screen.findByText(/Switching after/);
  expect(store.getState().models.activeModelId).toBe("basic");
  act(() => { store.dispatch({ type: "stream/finish", abortControllerId: "run" }); });
  await screen.findByText("Switched to Vision");
});

test("failed negotiation retains the old model and permits retry without exposing errors", async () => {
  const negotiate = vi.fn().mockRejectedValueOnce(new Error("private")).mockResolvedValueOnce(null);
  const store = setup({}, negotiate);
  click("Basic");
  select();
  expect((await screen.findByRole("alert")).textContent).not.toContain("private");
  expect(store.getState().models.activeModelId).toBe("basic");
  select();
  await waitFor(() => { expect(store.getState().models.activeModelId).toBe("vision"); });
});

test("custom trigger, option and parameter slots keep search and updates", () => {
  const store = setup({
    renderTrigger: model => "Pick " + String(model?.displayName),
    renderModelItem: (model, active) => active ? "Using " + model.id : model.id,
    renderParameterControls: ({ setParameters }) =>
      <button onClick={() => { setParameters({ topP: 0.4 }); }}>Precise</button>,
  });
  click("Pick Basic");
  expect(screen.getByRole("option", { name: "Using basic" })).toBeDefined();
  click("Precise");
  expect(store.getState().models.parameters.topP).toBe(0.4);
});
