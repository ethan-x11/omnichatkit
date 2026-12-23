import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { OmniChatProvider, SessionManager, type SessionManagerProps } from "../../../src";
import { createMemorySessionAdapter, createOmniChatStore, getActiveThread, type SessionRecord } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const input = { title: "Kyoto", createdAtMs: 1, updatedAtMs: 1, modelId: null, modelParameters: {},
  tags: [], pinned: false, archived: false };
const button = (name: string) => screen.getByRole("button", { name });
const key = (target: HTMLElement, value: string) => fireEvent.keyDown(target, { key: value });

function setup(props: SessionManagerProps = {}, records: SessionRecord[] = []) {
  const store = createOmniChatStore({ instanceId: "sessions" });
  for (const session of records) store.dispatch({ type: "session/upsert", session });
  render(<OmniChatProvider store={store} config={{ transport: { protocol: "custom",
    async *send() { yield await Promise.resolve({ type: "run-finished" as const }); },
  } }}><SessionManager variant="inline-drawer" {...props} /></OmniChatProvider>);
  return store;
}

test("session slots keep focus, actions and filter recovery while honoring existing empty overrides", async () => {
  setup({
    slots: { empty: "Original empty" },
    components: {
      SessionItem: ({ session }) => <>Trip to {session.title}</>,
      SessionActions: ({ children }) => <section>{children}</section>,
      SessionSearchEmpty: ({ query }) => <>No trips to {query}</>,
      SessionEmpty: () => <>Replacement empty</>,
    },
    classNames: { sessionManager: "manager", sessionRow: "row", sessionItem: "item", sessionSearchEmpty: "missing" },
  }, [{ ...input, id: "a" }]);
  expect(button("Trip to Kyoto").closest(".manager .row .item")).toBeTruthy();
  expect(screen.getByText("Rename").closest("section")).toBeTruthy();
  key(button("Trip to Kyoto"), "F2");
  key(screen.getByLabelText("Session title"), "Escape");
  expect(document.activeElement).toBe(button("Trip to Kyoto"));
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Nara" } });
  expect((await screen.findByText("No trips to Nara")).className).toBe("missing");
  fireEvent.click(button("Clear search"));
  await screen.findByText("Trip to Kyoto");
  fireEvent.click(button("Archived"));
  expect(screen.getByText("Original empty")).toBeDefined();
});

test("keyboard navigation has one session tab stop and supports select, rename, escape and search", async () => {
  const store = setup({}, [{ ...input, id: "a" }, { ...input, id: "b", title: "Osaka" }]);
  expect(button("Kyoto").tabIndex).toBe(0);
  expect(button("Osaka").tabIndex).toBe(-1);
  key(button("Kyoto"), "End");
  expect(document.activeElement).toBe(button("Osaka"));
  key(button("Osaka"), "ArrowDown");
  expect(document.activeElement).toBe(button("Kyoto"));
  key(button("Kyoto"), "ArrowUp");
  fireEvent.click(button("Osaka"));
  await waitFor(() => { expect(store.getState().activeSessionId).toBe("b"); });
  key(button("Osaka"), "Home");
  key(button("Kyoto"), "F2");
  key(screen.getByLabelText("Session title"), "Escape");
  expect(document.activeElement).toBe(button("Kyoto"));
  key(button("Kyoto"), "F2");
  const title = screen.getByLabelText("Session title");
  fireEvent.change(title, { target: { value: "Tokyo" } });
  fireEvent.submit(title);
  await screen.findByRole("button", { name: "Tokyo" });
  expect(document.activeElement).toBe(button("Tokyo"));
  fireEvent.keyDown(document, { key: "k", metaKey: true });
  expect(document.activeElement).toBe(screen.getByRole("searchbox"));
  vi.useFakeTimers();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Os" } });
  act(() => { vi.advanceTimersByTime(199); });
  expect(button("Tokyo")).toBeTruthy();
  act(() => { vi.advanceTimersByTime(1); });
  expect(screen.queryByRole("button", { name: "Tokyo" })).toBeNull();
});

test("deletion requires confirmation, allows undo and only commits after the toast", async () => {
  const storage = createMemorySessionAdapter();
  const session = await storage.create(input, "k");
  const remove = vi.spyOn(storage, "delete");
  const store = setup({ storage });
  fireEvent.click(await screen.findByRole("button", { name: "Kyoto" }));
  await waitFor(() => { expect(store.getState().activeSessionId).toBe(session.id); });
  key(button("Kyoto"), "Delete");
  fireEvent.click(button("Cancel"));
  expect(remove).not.toHaveBeenCalled();
  vi.useFakeTimers();
  key(button("Kyoto"), "Backspace");
  fireEvent.click(button("Delete session"));
  expect(screen.queryByRole("button", { name: "Kyoto" })).toBeNull();
  fireEvent.click(button("Undo"));
  await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
  expect(remove).not.toHaveBeenCalled();
  key(button("Kyoto"), "Delete");
  fireEvent.click(button("Delete session"));
  await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
  expect(remove).toHaveBeenCalledOnce();
  expect(store.getState().sessionOrder).toEqual([]);
});

test.each(["Reload", "Fork"])("a stale rename pauses and %s resolves it with the transcript", async choice => {
  const storage = createMemorySessionAdapter();
  const session = await storage.create(input, "k");
  await storage.appendMessages(session.id, [{ id: "m", parentId: null, sessionId: session.id, role: "user",
    createdAtMs: 1, parts: [{ id: "p", type: "text", text: "Train", isStreaming: false }] }]);
  const store = setup({ storage });
  fireEvent.click(await screen.findByRole("button", { name: "Kyoto" }));
  await waitFor(() => { expect(getActiveThread(store.getState())).toHaveLength(1); });
  await storage.update(session.id, { title: "Remote" });
  key(button("Kyoto"), "F2");
  const title = screen.getByLabelText("Session title");
  fireEvent.change(title, { target: { value: "Local" } });
  fireEvent.submit(title);
  fireEvent.click(await screen.findByRole("button", { name: choice }));
  await waitFor(() => {
    const state = store.getState();
    expect(state.sessionsById[state.activeSessionId ?? ""]?.title).toBe(choice === "Fork" ? "Local" : "Remote");
  });
  expect(getActiveThread(store.getState())[0]?.parts[0]).toMatchObject({ text: "Train" });
  expect((await storage.get(session.id))?.session.title).toBe("Remote");
});

test("cursor paging and retrying a failed update preserve the selected session", async () => {
  const storage = createMemorySessionAdapter();
  for (let i = 0; i < 31; i++) await storage.create({ ...input, updatedAtMs: i, title: "Trip " + String(i) }, String(i));
  const store = setup({ storage });
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  fireEvent.click(await screen.findByRole("button", { name: "Trip 0" }));
  await waitFor(() => { expect(store.getState().activeSessionId).not.toBeNull(); });
  const id = store.getState().activeSessionId ?? "";
  const update = vi.spyOn(storage, "update").mockRejectedValueOnce(new Error("private"));
  fireEvent.click(button("Pin Trip 0"));
  await screen.findByRole("alert");
  expect(store.getState().sessionsById[id]?.pinned).toBe(false);
  fireEvent.click(button("Retry"));
  await screen.findByRole("button", { name: "Undo" });
  expect(update).toHaveBeenCalledTimes(2);
  expect(store.getState().sessionsById[id]?.pinned).toBe(true);
  fireEvent.click(button("Undo"));
  await waitFor(() => { expect(store.getState().sessionsById[id]?.pinned).toBe(false); });
});

test("renaming a saved chat preserves its current model and unsynced parameters", async () => {
  const storage = createMemorySessionAdapter();
  const row = await storage.create(input, "k");
  const store = setup({ storage });
  fireEvent.click(await screen.findByRole("button", { name: "Kyoto" }));
  await waitFor(() => { expect(store.getState().activeSessionId).toBe(row.id); });
  act(() => { store.dispatch({ type: "session/upsert", session: {
    ...row, modelId: "local", modelParameters: { temperature: 0.5 },
  } }); });
  key(button("Kyoto"), "F2");
  const title = screen.getByLabelText("Session title");
  fireEvent.change(title, { target: { value: "Rail" } });
  fireEvent.submit(title);
  await waitFor(() => { expect(store.getState().sessionsById[row.id]?.title).toBe("Rail"); });
  expect(store.getState().models).toMatchObject({ activeModelId: "local", parameters: { temperature: 0.5 } });
});

test("custom state slots, retry with the same query and late list responses", async () => {
  const storage = createMemorySessionAdapter();
  const list = vi.spyOn(storage, "list").mockRejectedValueOnce(new Error("private"));
  setup({ storage, slots: { loading: "Loading history", empty: "No history", searchEmpty: "No hits", error: "Offline" } });
  expect(screen.getByText("Loading history")).toBeTruthy();
  await screen.findByText("Offline");
  fireEvent.click(button("Retry"));
  await screen.findByText("No history");
  let finish!: () => void;
  list.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => { resolve({ sessions: [{ ...input, id: "late" }], nextCursor: null }); };
  }));
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "Ky" } });
  await waitFor(() => { expect(list).toHaveBeenCalledTimes(3); });
  list.mockRejectedValueOnce(new Error("private"));
  fireEvent.change(search, { target: { value: "Osaka" } });
  await screen.findByText("Offline");
  fireEvent.click(button("Retry"));
  await screen.findByText("No hits");
  await act(async () => { finish(); await Promise.resolve(); });
  expect(screen.getByText("No hits")).toBeTruthy();
  expect(list.mock.calls.at(-1)?.[0].query).toBe("Osaka");
  fireEvent.click(button("Clear search"));
  await screen.findByText("No history");
});
