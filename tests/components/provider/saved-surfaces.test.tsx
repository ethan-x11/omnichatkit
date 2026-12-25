import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  ChatManager, OmniChatProvider, SessionManager, useOmniChat, useToolCalls, type OmniChatConfig, type OmniChatRuntime,
} from "../../../src";
import {
  createMemorySessionAdapter, createOmniChatStore, type NormalizedStreamEvent, type SessionStorageAdapter,
  type SurfaceState, type TransportAdapter,
} from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { vi.useRealTimers(); });

const basic = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const form = (surfaceId: string, city = "") => ({ version: "1.0" as const, createSurface: {
  surfaceId, sendDataModel: true, dataModel: { city, state: "Open" }, components: [
    { id: "root", component: "Column", children: ["state", "city", "book"] },
    { id: "state", component: "Text", text: { "@path": "/state" } },
    { id: "city", component: "TextField", label: "City", value: { "@path": "/city" } },
    { id: "book", component: "Button", child: "book_label", action: { event: { name: "book" } } },
    { id: "book_label", component: "Text", text: "Book" },
  ] } });
const say = (delta: string): NormalizedStreamEvent => ({ type: "text-delta", partId: "a", delta });
const remove = { version: "1.0" as const, deleteSurface: { surfaceId: "form" } };

/** "form Oslo" draws a form for Oslo, "remove" deletes it, "fare" calls a tool. Each reply ends with "Done: …". */
function agent(changes: Partial<TransportAdapter> = {}) {
  const sendProtocolEnvelope = vi.fn<NonNullable<TransportAdapter["sendProtocolEnvelope"]>>().mockResolvedValue([
    { version: "1.0", updateDataModel: { surfaceId: "form", path: "/state", value: "Booked" } }]);
  const transport: TransportAdapter = { protocol: "custom", sendProtocolEnvelope, async *send({ messages }) {
    const content = messages.at(-1)?.content;
    const text = typeof content === "string" ? content : "";
    await Promise.resolve();
    if (text.startsWith("form")) yield { type: "a2ui", payload: form("form", text.slice(5)) };
    if (text === "remove") yield { type: "a2ui", payload: remove };
    if (text === "fare") {
      const call = { toolCallId: "call-1", toolName: "fare" };
      yield { type: "tool-call", payload: { type: "start", ...call } };
      yield { type: "tool-call", payload: { type: "input-available", ...call, input: { city: "Oslo" } } };
      yield { type: "tool-call", payload: { type: "output-available", ...call, output: "9 euro" } };
    }
    yield say("Done: " + text);
    yield { type: "run-finished" };
  }, ...changes };
  return { transport, sendProtocolEnvelope };
}

let runtime!: OmniChatRuntime;
let calls: readonly unknown[] = [];
function Probe() {
  runtime = useOmniChat();
  calls = useToolCalls();
  return null;
}

type Memory = ReturnType<typeof createMemorySessionAdapter>;
function open(sessionStorage: SessionStorageAdapter, config: Partial<OmniChatConfig> = {}, children?: ReactNode) {
  const page = agent();
  const view = render(<StrictMode><OmniChatProvider config={{ transport: page.transport, sessionStorage, ...config }}>
    <Probe /><SessionManager /><ChatManager />{children}
  </OmniChatProvider></StrictMode>);
  return { ...page, view };
}
async function ask(text: string) {
  await waitFor(() => { expect(screen.getByRole("button", { name: "Send" })).toBeTruthy(); });
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Done: " + text);
  await waitFor(() => { expect(screen.getAllByRole("button", { name: "Regenerate" }).at(-1)?.hasAttribute("disabled")).toBe(false); });
}
/** The form in the newest reply. */
function city() {
  const field = screen.getAllByRole<HTMLInputElement>("textbox", { name: "City" }).at(-1);
  if (!field) throw new Error("Expected a form");
  return field;
}
const type = (value: string) => { fireEvent.change(city(), { target: { value } }); };
async function reopen(title: string) { fireEvent.click(await screen.findByRole("button", { name: title })); }
const newChat = () => { fireEvent.click(screen.getByRole("button", { name: "New chat" })); };
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
async function saved(storage: SessionStorageAdapter) {
  const [row] = (await storage.list({ limit: 1 })).sessions;
  return storage.get(row?.id ?? "");
}
const model = async (storage: SessionStorageAdapter) => (await saved(storage))?.surfaces?.map(({ dataModel }) => dataModel);

test("a chat returns with its form, everything typed, the result of its button and its tool card", async () => {
  const storage = createMemorySessionAdapter();
  const first = open(storage);
  await ask("form Rome");
  type("Oslo");
  fireEvent.click(screen.getByRole("button", { name: "Book" }));
  await screen.findByText("Booked");
  // Nothing else happens before the page closes.
  first.view.unmount();
  await wait(0);
  expect(await model(storage)).toEqual([{ city: "Oslo", state: "Booked" }]);

  const second = open(storage);
  await reopen("form Rome");
  expect(await screen.findByText("Booked")).toBeTruthy();
  expect(city().value).toBe("Oslo");
  await ask("fare");
  second.view.unmount();

  const third = open(storage);
  await reopen("form Rome");
  expect(await screen.findByText("9 euro")).toBeTruthy();
  expect(screen.getByText("Complete")).toBeTruthy();
  expect(calls).toMatchObject([{ toolName: "fare", args: { city: "Oslo" }, status: "output-available" }]);
  // An opened form still reaches the chat it belongs to.
  fireEvent.click(screen.getByRole("button", { name: "Book" }));
  await waitFor(() => { expect(third.sendProtocolEnvelope).toHaveBeenCalledTimes(1); });
  const [message, metadata] = third.sendProtocolEnvelope.mock.calls[0] ?? [];
  expect(message).toMatchObject({ action: { name: "book", surfaceId: "form" } });
  expect(metadata).toMatchObject({ threadId: runtime.store.getState().activeSessionId,
    a2uiRendererDataModel: { surfaces: { form: { city: "Oslo" } } } });
  // The agent numbers its calls again after a restart.
  await ask("fare");
  expect(calls).toHaveLength(2);
});

test("changes are saved a second after the last one, or at once when the tab is hidden, and only once", async () => {
  const storage = createMemorySessionAdapter();
  const save = vi.spyOn(storage, "saveSurfaces");
  open(storage);
  await ask("form Rome");
  await waitFor(() => { expect(save).toHaveBeenCalledTimes(1); });
  const { etag } = runtime.store.getState().sessionsById[runtime.store.getState().activeSessionId ?? ""] ?? {};
  type("O");
  await wait(900);
  type("Oslo");
  await wait(900);
  expect(save).toHaveBeenCalledTimes(1);
  await wait(200);
  expect(save).toHaveBeenCalledTimes(2);
  expect(await model(storage)).toMatchObject([{ city: "Oslo" }]);
  await wait(5000);
  expect(save).toHaveBeenCalledTimes(2);

  type("Bergen");
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  await wait(0);
  expect(save).toHaveBeenCalledTimes(3);
  expect(await model(storage)).toMatchObject([{ city: "Bergen" }]);
  vi.restoreAllMocks();
  // Typing in a form does not make the chat look changed to another tab.
  expect((await saved(storage))?.session.etag).toBe(etag);
});

test("a failed save offers Retry but never holds up the chat", async () => {
  const storage = createMemorySessionAdapter();
  const save = vi.spyOn(storage, "saveSurfaces").mockRejectedValue(new Error("private error"));
  open(storage);
  await ask("form Rome");
  type("Oslo");
  const retry = await screen.findByRole("button", { name: "Retry" });
  expect(retry.parentElement?.textContent).toContain("Could not save this conversation.");
  await ask("hello");
  expect((await saved(storage))?.messages).toHaveLength(4);
  expect(await model(storage)).toBeUndefined();
  save.mockRestore();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Retry" })).toBeNull(); });
  expect(await model(storage)).toMatchObject([{ city: "Oslo" }]);
  expect(document.body.textContent).not.toContain("private error");
});

test("surfaces the agent deletes are deleted from storage, and a new one with the same ID replaces them", async () => {
  const storage = createMemorySessionAdapter();
  open(storage);
  await ask("form Rome");
  await ask("remove");
  await waitFor(async () => { expect(await model(storage)).toBeUndefined(); });
  await ask("form Oslo");
  await waitFor(async () => { expect(await model(storage)).toMatchObject([{ city: "Oslo" }]); });
  type("Bergen");
  await wait(1000);
  expect(await model(storage)).toMatchObject([{ city: "Bergen" }]);
});

test("two chats that use the same surface ID never see each other's data", async () => {
  const storage = createMemorySessionAdapter();
  const first = open(storage);
  await ask("form Rome");
  type("Rome, Italy");
  newChat();
  await waitFor(() => { expect(screen.queryByRole("article")).toBeNull(); });
  await ask("form Oslo");
  type("Oslo, Norway");
  const check = async () => {
    for (const [title, value] of [["form Rome", "Rome, Italy"], ["form Oslo", "Oslo, Norway"], ["form Rome", "Rome, Italy"]] as const) {
      await reopen(title);
      await waitFor(() => { expect(city().value).toBe(value); });
    }
  };
  await check();
  first.view.unmount();
  await wait(0);
  open(storage);
  await check();
  type("Turin");
  await reopen("form Oslo");
  await wait(1000);
  const { sessions } = await storage.list({ limit: 5 });
  const models = await Promise.all(sessions.map(async ({ id, title }) => [title, (await storage.get(id))?.surfaces?.[0]?.dataModel.city]));
  expect(Object.fromEntries(models)).toEqual({ "form Rome": "Turin", "form Oslo": "Oslo, Norway" });
});

test("a deleted chat takes its surfaces with it and saves nothing more", async () => {
  const storage = createMemorySessionAdapter();
  open(storage);
  await ask("form Rome");
  await wait(0);
  const save = vi.spyOn(storage, "saveSurfaces");
  type("Oslo");
  const id = runtime.store.getState().activeSessionId ?? "";
  act(() => { runtime.store.dispatch({ type: "session/remove", sessionId: id }); });
  expect(runtime.processor.getSurface("form")).toBeUndefined();
  await wait(2000);
  expect(save).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

/** Holds back the next save of a reply. */
function slow(storage: Memory) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const append = storage.appendMessages.bind(storage);
  vi.spyOn(storage, "appendMessages").mockImplementationOnce(async (...args) => { await gate; return append(...args); });
  return () => { release(); return wait(0); };
}
async function askSlowly(text: string) {
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Done: " + text);
  await waitFor(() => { expect(runtime.store.getState().stream.activeMessageId).toBeNull(); });
}

test("leaving the page while a reply is being saved keeps its form", async () => {
  const storage = createMemorySessionAdapter();
  const release = slow(storage);
  const { view } = open(storage);
  await askSlowly("form Rome");
  type("Oslo");
  view.unmount();
  await wait(0);
  await release();
  expect((await saved(storage))?.messages).toHaveLength(2);
  expect(await model(storage)).toMatchObject([{ city: "Oslo" }]);
});

test("deleting a chat drops the saves that still wait for it", async () => {
  const storage = createMemorySessionAdapter();
  const save = vi.spyOn(storage, "saveSurfaces");
  const release = slow(storage);
  open(storage);
  await askSlowly("form Rome");
  type("Oslo");
  await wait(1100);
  const id = runtime.store.getState().activeSessionId ?? "";
  act(() => { runtime.store.dispatch({ type: "session/remove", sessionId: id }); });
  await release();
  expect(save).not.toHaveBeenCalled();
});

test("a form is still there to save when React removes the chat on its own schedule", async () => {
  const storage = createMemorySessionAdapter();
  const { view } = open(storage);
  await ask("form Rome");
  view.unmount();
  await wait(0);
  // Outside act, React runs passive effects later than it would in every other test here.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  let hide!: () => void;
  function Page() {
    const [shown, setShown] = useState(true);
    hide = () => { setShown(false); };
    return shown && <OmniChatProvider config={{ transport: agent().transport, sessionStorage: storage }}><Probe /></OmniChatProvider>;
  }
  root.render(<Page />);
  await vi.waitFor(() => { expect(host.childElementCount).toBe(1); });
  const snapshot = await saved(storage);
  if (!snapshot) throw new Error("Expected a chat");
  runtime.store.dispatch({ type: "session/load", snapshot });
  runtime.processor.getSurface("form")?.model.update({ path: "/city", value: "Bergen" });
  hide();
  await vi.waitFor(() => { expect(host.childElementCount).toBe(0); });
  await vi.advanceTimersByTimeAsync(50);
  root.unmount();
  host.remove();
  vi.unstubAllGlobals();
  expect(await model(storage)).toMatchObject([{ city: "Bergen" }]);
});

async function store(storage: Memory, surfaces: SurfaceState[], title = "Trip") {
  const row = await storage.create({ title, createdAtMs: 1, updatedAtMs: 1, tags: [], pinned: false, archived: false,
    modelId: null, modelParameters: {} }, title);
  await storage.appendMessages(row.id, [{ id: title, sessionId: row.id, parentId: null, role: "assistant", createdAtMs: 1, parts: [
    { type: "text", id: "t", text: "Your trip", isStreaming: false },
    ...surfaces.map(({ surfaceId }) => ({ type: "a2ui-surface" as const, id: surfaceId, surfaceId, placement: "inline" as const })),
  ] }]);
  await storage.saveSurfaces(row.id, { surfaces, removedIds: [] });
  return row.id;
}
const label = (surfaceId: string, text: string, catalogId = basic): SurfaceState => ({ surfaceId, catalogId, sendDataModel: false,
  dataModel: {}, componentsById: new Map([["root", { id: "root", component: "Text", text }]]) });

test("a surface that is no longer valid is skipped, and the agent hears nothing about it", async () => {
  const storage = createMemorySessionAdapter();
  await store(storage, [label("old", "Old", "urn:removed"), label("card", "Gate 4")]);
  const save = vi.spyOn(storage, "saveSurfaces");
  const { sendProtocolEnvelope } = open(storage);
  await reopen("Trip");
  expect(await screen.findByText("Gate 4")).toBeTruthy();
  expect(screen.getByText("Your trip")).toBeTruthy();
  await wait(2000);
  expect(sendProtocolEnvelope).not.toHaveBeenCalled();
  // Opening a chat is not a change.
  expect(save).not.toHaveBeenCalled();
});

test("an app can load a chat itself, before or after the first render and on the server", async () => {
  const storage = createMemorySessionAdapter();
  const snapshot = await storage.get(await store(storage, [label("card", "Gate 4")]));
  if (!snapshot) throw new Error("Expected a chat");
  const filled = createOmniChatStore({ instanceId: "host" });
  filled.dispatch({ type: "session/load", snapshot });
  const page = <OmniChatProvider store={filled} config={{ transport: agent().transport }}><Probe /><ChatManager /></OmniChatProvider>;
  expect(renderToString(page)).toContain("Gate 4");
  render(page);
  expect(screen.getByText("Gate 4")).toBeTruthy();
  act(() => {
    runtime.store.dispatch({ type: "session/load", snapshot: { session: { ...snapshot.session, id: "next" },
      messages: snapshot.messages.map(message => ({ ...message, id: "n", sessionId: "next" })), surfaces: [label("card", "Gate 9")] } });
  });
  expect(screen.getByText("Gate 9")).toBeTruthy();
});

test("new catalogs never draw the surfaces of another chat", async () => {
  const storage = createMemorySessionAdapter();
  for (const trip of ["1", "2"]) await store(storage, [label("card", "Gate " + trip)], "Trip " + trip);
  const { transport } = agent();
  const page = (a2uiCatalogs: OmniChatConfig["a2uiCatalogs"] = []) =>
    <OmniChatProvider config={{ transport, sessionStorage: storage, a2uiCatalogs }}><SessionManager /><ChatManager /></OmniChatProvider>;
  const view = render(page());
  for (const trip of ["1", "2"]) {
    await reopen("Trip " + trip);
    await screen.findByText("Gate " + trip);
  }
  const custom = { catalogId: "urn:demo", schema: { components: {} }, components: {} };
  view.rerender(page([custom]));
  expect(screen.getByText("Gate 2")).toBeTruthy();
  await reopen("Trip 1");
  view.rerender(page());
  await waitFor(() => { expect(screen.queryByText("Gate 2")).toBeNull(); });
});

test("a surface the app drew before loading its chat is kept and saved", async () => {
  const storage = createMemorySessionAdapter();
  const get = storage.get.bind(storage);
  await store(storage, [label("card", "Gate 4")]);
  const { view } = open({ ...storage, get: id => {
    runtime.processor.process({ version: "1.0", createSurface: { surfaceId: "card",
      components: [{ id: "root", component: "Text", text: "Gate 5" }] } });
    return get(id);
  } });
  await reopen("Trip");
  expect(await screen.findByText("Gate 5")).toBeTruthy();
  view.unmount();
  await wait(0);
  open(storage);
  await reopen("Trip");
  expect(await screen.findByText("Gate 5")).toBeTruthy();
});

test("a chat that left memory returns with its surfaces, also after its ID was used elsewhere", async () => {
  const storage = createMemorySessionAdapter();
  for (let trip = 1; trip <= 7; trip++) await store(storage, [label("card", "Gate " + String(trip))], "Trip " + String(trip));
  open(storage);
  for (const trip of [1, 2, 3, 4, 5, 6, 7, 1, 4]) {
    await reopen("Trip " + String(trip));
    expect(await screen.findByText("Gate " + String(trip))).toBeTruthy();
  }
});

test.each([["Reload", "Remote"], ["Fork", "Mine"]])("%s after a conflict shows the matching surface", async (choice, expected) => {
  const storage = createMemorySessionAdapter();
  const { components, ...surface } = form("form").createSurface;
  const id = await store(storage, [{ ...surface, catalogId: basic, componentsById: new Map(components.map(item => [item.id, item])) }]);
  open(storage);
  await reopen("Trip");
  await screen.findByRole("textbox", { name: "City" });
  await storage.update(id, { title: "Trip" });
  const remote = (await storage.get(id))?.surfaces?.[0];
  if (!remote) throw new Error("Expected a surface");
  await storage.saveSurfaces(id, { surfaces: [{ ...remote, dataModel: { city: "Remote" } }], removedIds: [] });
  vi.spyOn(storage, "saveSurfaces").mockResolvedValueOnce();
  type("Mine");
  await wait(1000);
  const row = within(document.querySelector('[data-slot="oc-session-manager"]') as HTMLElement);
  fireEvent.click(row.getByRole("button", { name: /^Pin/ }));
  fireEvent.click(await screen.findByRole("button", { name: choice }));
  await waitFor(() => { expect(screen.queryByRole("button", { name: choice })).toBeNull(); });
  await waitFor(() => { expect(city().value).toBe(expected); });
  const active = runtime.store.getState().activeSessionId ?? "";
  expect(active === id).toBe(choice === "Reload");
  expect((await storage.get(active))?.surfaces?.[0]?.dataModel.city).toBe(expected);
  expect((await storage.get(id))?.surfaces?.[0]?.dataModel.city).toBe("Remote");
});

test("storage without saveSurfaces works as before", async () => {
  const storage: SessionStorageAdapter = { ...createMemorySessionAdapter() };
  delete storage.saveSurfaces;
  const { view } = open(storage);
  await ask("form Rome");
  type("Oslo");
  await wait(2000);
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  view.unmount();
  open(storage);
  await reopen("form Rome");
  expect(await screen.findByText("Done: form Rome")).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: "City" })).toBeNull();
});

test("onBeforePersistSurfaces masks or skips what is saved and leaves the page alone", async () => {
  const storage = createMemorySessionAdapter();
  const seen = vi.fn();
  open(storage, { middleware: [{
    onBeforePersistSurfaces: surfaces => surfaces.filter(({ surfaceId }) => surfaceId !== "private")
      .map(surface => ({ ...surface, dataModel: { ...surface.dataModel, city: "hidden" } })),
  }, { onBeforePersistSurfaces: seen }] });
  await ask("form Rome");
  await waitFor(async () => { expect(await model(storage)).toEqual([{ city: "hidden", state: "Open" }]); });
  expect(city().value).toBe("Rome");
  expect(seen).toHaveBeenCalledTimes(1);
});

test("a failing mask blocks the save and reports it", async () => {
  const storage = createMemorySessionAdapter();
  const save = vi.spyOn(storage, "saveSurfaces");
  const onError = vi.fn();
  open(storage, { middleware: [{ onBeforePersistSurfaces: () => { throw new Error("No key"); }, onError }] });
  await ask("form Rome");
  expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
  expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "No key" }));
  expect(save).not.toHaveBeenCalled();
});
