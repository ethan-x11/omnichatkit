import { StrictMode, useContext } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { OmniChatContext, OmniChatProvider, type OmniChatRuntime } from "../../../src";
import { basicCatalogId } from "../../../src/a2ui";
import { createOmniChatStore, type TransportAdapter } from "../../../src/core";
import { useOmniMotion } from "../../../src/motion";

const transport: TransportAdapter = {
  protocol: "custom",
  async *send() {
    yield await Promise.resolve({ type: "text-delta" as const, partId: "answer", delta: "hello" });
    yield { type: "a2ui", payload: { version: "1.0", createSurface: {
      surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Hello" }],
    } } };
    yield { type: "run-finished" };
  },
};
const request = { threadId: "chat", runId: "1", messages: [] };

function Probe({ read }: { read: (runtime: OmniChatRuntime) => void }) {
  const runtime = useContext(OmniChatContext);
  const motion = useOmniMotion();
  if (!runtime) throw new Error("Missing provider");
  read(runtime);
  return <span>{motion.instanceId} {motion.preset}</span>;
}

function seed({ store }: OmniChatRuntime) {
  store.dispatch({ type: "session/upsert", session: { id: "chat", title: "Demo", modelId: null, tags: [],
    pinned: false, archived: false, createdAtMs: 1, updatedAtMs: 1, modelParameters: {} } });
  store.dispatch({ type: "session/select", sessionId: "chat" });
  store.dispatch({ type: "message/append", message: { id: "reply", sessionId: "chat", role: "assistant",
    parts: [], parentId: null, createdAtMs: 1 } });
}

test("strict mode isolates stores, registry overrides, themes, motion and generated IDs across providers", () => {
  let a!: OmniChatRuntime;
  let b!: OmniChatRuntime;
  const custom = { catalogId: "urn:demo", schema: { components: { Demo: {} } }, components: { Demo: () => "Demo" } };
  const pair = (dark: boolean) => <StrictMode>
    <OmniChatProvider config={{ transport, theme: dark ? "dark" : "light", motionPreset: "none", a2uiCatalogs: [custom] }}>
      <Probe read={value => { a = value; }} />
    </OmniChatProvider>
    <OmniChatProvider config={{ transport }}><Probe read={value => { b = value; }} /></OmniChatProvider>
  </StrictMode>;
  const view = render(pair(true));
  const id = a.store.getState().instanceId;
  expect(id).not.toBe(b.store.getState().instanceId);
  expect(screen.getByText(id + " none").closest("[data-theme]")?.getAttribute("data-theme")).toBe("dark");
  expect(a.registry.get(custom.catalogId)).toBeDefined();
  expect(b.registry.get(custom.catalogId)).toBeUndefined();
  expect(Object.keys(b.registry.get(basicCatalogId)?.components ?? {})).toHaveLength(18);
  seed(a);
  const original = a;
  view.rerender(pair(false));
  expect(a.store).toBe(original.store);
  expect(a.processor).toBe(original.processor);
  expect(a.store.getState().activeSessionId).toBe("chat");
  expect(b.store.getState().activeSessionId).toBeNull();
  expect(renderToStaticMarkup(pair(true))).toContain('data-theme="dark"');
});

test("external stores receive transformed streams, A2UI actions use current middleware and surfaces expire on unmount", async () => {
  let runtime!: OmniChatRuntime;
  const store = createOmniChatStore({ instanceId: "host" });
  const stop = vi.spyOn(store, "stopStream");
  const sendProtocolEnvelope = vi.fn<NonNullable<TransportAdapter["sendProtocolEnvelope"]>>().mockResolvedValue([]);
  const adapter = { ...transport, sendProtocolEnvelope };
  const tree = (name: string) => <StrictMode><OmniChatProvider store={store} config={{ transport: adapter, middleware: [{
    onStreamChunk: event => event.type === "text-delta" ? { ...event, delta: "redacted" } : event,
    onA2UIAction: action => ({ ...action, name }),
  }] }}><Probe read={value => { runtime = value; }} /></OmniChatProvider></StrictMode>;
  const view = render(tree("first"));
  expect(runtime.store).toBe(store);
  seed(runtime);
  await expect(runtime.startStream("reply", request).done).resolves.toBe("complete");
  expect(store.getState().messagesById.reply?.parts[0]).toMatchObject({ text: "redacted" });
  const surface = runtime.processor.getSurface("trip");
  expect(surface?.root?.text).toBe("Hello");
  view.rerender(tree("second"));
  await runtime.processor.dispatchAction("trip", "root", { event: { name: "original" } });
  expect(sendProtocolEnvelope.mock.calls[0]?.[0]).toMatchObject({ action: { name: "second" } });
  view.unmount();
  await act(() => Promise.resolve());
  expect(surface?.signal.aborted).toBe(true);
  expect(stop).not.toHaveBeenCalled();
  expect(store.getState().activeSessionId).toBe("chat");
});

test("agent calls outlive a session switch and keep the chat that owns them", async () => {
  let runtime!: OmniChatRuntime;
  let settle!: (side: string) => void;
  const side = new Promise<string>(resolve => { settle = resolve; });
  const signature = { type: "object", properties: { "@call": { const: "doorSide" } }, required: ["@call"] };
  const catalog = { catalogId: "urn:rail", components: {},
    schema: { components: {}, functions: { doorSide: { ...signature, returnType: "string", allowedCallers: "rendererOrAgent" } } },
    functions: { doorSide: { execute: () => side } } };
  const sendProtocolEnvelope = vi.fn<NonNullable<TransportAdapter["sendProtocolEnvelope"]>>().mockResolvedValue([
    { version: "1.0", updateComponents: { surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Left" }] } }]);
  const adapter: TransportAdapter = { ...transport, sendProtocolEnvelope, async *send(input) {
    for await (const event of transport.send(input)) {
      if (event.type === "run-finished") yield { type: "a2ui", payload: { version: "1.0", callRendererFunction: {
        functionCallId: "doors", callFunction: { "@call": "doorSide", catalogId: "urn:rail" } } } };
      yield event;
    }
  } };
  render(<OmniChatProvider config={{ transport: adapter, a2uiCatalogs: [catalog] }}>
    <Probe read={value => { runtime = value; }} /></OmniChatProvider>);
  seed(runtime);
  await runtime.startStream("reply", request).done;
  runtime.store.dispatch({ type: "session/select", sessionId: null });
  settle("left");
  await vi.waitFor(() => { expect(runtime.processor.getSurface("trip")?.root?.text).toBe("Left"); });
  expect(sendProtocolEnvelope).toHaveBeenCalledExactlyOnceWith(
    { version: "1.0", rendererFunctionResponse: { functionCallId: "doors", value: "left" } },
    expect.objectContaining({ threadId: "chat" }), expect.anything());
});

test("an unreachable agent settles waiting expressions, and replies to an error are never processed", async () => {
  let runtime!: OmniChatRuntime;
  const failing = vi.fn<NonNullable<TransportAdapter["sendProtocolEnvelope"]>>().mockImplementation(message =>
    "error" in message ? Promise.resolve([{ version: "1.0", updateDataModel: { surfaceId: "gone", value: {} } }])
      : Promise.reject(new Error("Offline")));
  const onError = vi.fn();
  const tree = (adapter: TransportAdapter) => <OmniChatProvider config={{ transport: adapter, middleware: [{ onError }] }}>
    <Probe read={value => { runtime = value; }} /></OmniChatProvider>;
  const view = render(tree({ ...transport, sendProtocolEnvelope: failing }));
  seed(runtime);
  await runtime.startStream("reply", request).done;
  const fare = { "@call": "fare", catalogId: "urn:rail" };
  await expect(runtime.processor.bind("trip", "string", fare)).resolves.toBeNull();
  await vi.waitFor(() => { expect(failing).toHaveBeenCalledTimes(2); });
  expect(failing.mock.calls[1]?.[0]).toMatchObject({ error: { code: "EXPRESSION_ERROR", message: "Agent function unavailable" } });
  expect(onError).toHaveBeenCalledExactlyOnceWith(new Error("Offline"));
  // A transport without the channel fails the same way instead of waiting for the 30-second timeout.
  view.rerender(tree(transport));
  await expect(runtime.processor.bind("trip", "string", fare)).resolves.toBeNull();
  expect(failing).toHaveBeenCalledTimes(2);
});

test("unmount cancels a provider stream before pending middleware can send", async () => {
  let runtime!: OmniChatRuntime;
  const host = { ...transport, send: vi.fn(transport.send.bind(transport)) };
  const view = render(<OmniChatProvider config={{ transport: host, middleware: [{ onBeforeSend: () => Promise.resolve() }] }}>
    <Probe read={value => { runtime = value; }} />
  </OmniChatProvider>);
  seed(runtime);
  const handle = runtime.startStream("reply", request);
  view.unmount();
  await expect(handle.done).resolves.toBe("stopped");
  expect(host.send).not.toHaveBeenCalled();
});

test("a sink receives surface timings and frames missed while a reply streams", async () => {
  try {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => callbacks.push(run));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const recordMetric = vi.fn();
    let finish!: () => void;
    const paused = new Promise<void>(resolve => { finish = resolve; });
    let runtime!: OmniChatRuntime;
    render(<OmniChatProvider config={{ telemetry: { recordMetric, startSpan: () => ({ end: vi.fn() }) },
      transport: { protocol: "custom", async *send(input) { await paused; yield* transport.send(input); } } }}>
      <Probe read={value => { runtime = value; }} /></OmniChatProvider>);
    seed(runtime);
    const paint = (time: number) => { callbacks.pop()?.(time); };
    const { done } = runtime.startStream("reply", request);
    // 60 and 120 Hz frames are on time. A 50 ms frame misses two.
    for (const time of [1000, 1016.7, 1025, 1033.4, 1083.4]) paint(time);
    document.dispatchEvent(new Event("visibilitychange"));
    paint(9000);
    finish();
    await done;
    await vi.waitFor(() => { expect(recordMetric).toHaveBeenCalledWith("ui.motion.frame_drop_count", 2); });
    expect(recordMetric).toHaveBeenCalledWith("a2ui.message.apply_ms", expect.any(Number));
  } finally {
    vi.unstubAllGlobals();
  }
});
