import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import {
  ChatManager, OmniChatProvider, SessionControls, SessionManager, type SessionManagerProps,
} from "../../../src";
import { createMemorySessionAdapter, createOmniChatStore, type TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
afterEach(() => { vi.unstubAllGlobals(); });

const session = { title: "Kyoto", createdAtMs: 1, updatedAtMs: 1, modelId: null, modelParameters: {},
  tags: [], pinned: false, archived: false };
const transport: TransportAdapter = { protocol: "custom",
  async *send() { yield await Promise.resolve({ type: "run-finished" as const }); } };
const button = (name: string) => screen.getByRole("button", { name });
const absent = (name: string) => screen.queryByRole("button", { name }) === null;
const popup = () => screen.queryByRole("dialog", { name: "Sessions" });
const root = () => document.querySelector('[data-slot="oc-session-manager"]') as HTMLElement;

function resize(width: number) {
  vi.stubGlobal("innerWidth", width);
  fireEvent(window, new Event("resize"));
}

function setup(children: ReactNode) {
  const store = createOmniChatStore({ instanceId: "controls" });
  for (const [id, title] of [["a", "Kyoto"], ["b", "Osaka"]] as const) {
    store.dispatch({ type: "session/upsert", session: { ...session, id, title } });
  }
  store.dispatch({ type: "session/select", sessionId: null });
  const view = render(<StrictMode><OmniChatProvider store={store} config={{ transport }}>{children}</OmniChatProvider></StrictMode>);
  return { store, view };
}

test.each([
  ["before", <><SessionControls key="c" /><SessionManager key="m" /></>],
  ["after", <><SessionManager key="m" /><SessionControls key="c" /></>],
])("controls placed %s the manager take over its button and New chat", (_, children) => {
  const { store } = setup(children);
  expect(screen.getAllByRole("button", { name: "Sessions" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "New chat" })).toHaveLength(1);
  const history = button("Sessions");
  expect(root().contains(history)).toBe(false);
  expect(history.getAttribute("aria-expanded")).toBe("true");
  expect(history.getAttribute("aria-haspopup")).toBeNull();
  expect(document.getElementById(history.getAttribute("aria-controls") ?? "")?.contains(button("Kyoto"))).toBe(true);
  // One search row replaces the list's own New chat row.
  expect(within(root()).getByRole("searchbox").compareDocumentPosition(button("Archived"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  fireEvent.click(history);
  expect(history.getAttribute("aria-expanded")).toBe("false");
  expect(absent("Kyoto")).toBe(true);
  expect(root().childElementCount).toBe(0);
  fireEvent.click(history);
  fireEvent.click(button("Kyoto"));
  expect(store.getState().activeSessionId).toBe("a");
  // The sidebar stays open beside the chat.
  expect(history.getAttribute("aria-expanded")).toBe("true");
});

test("New chat leaves the open chat, keeps focus and waits while there is nothing to leave", async () => {
  const { store } = setup(<><SessionControls /><SessionManager /></>);
  const create = button("New chat");
  expect(create.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(create);
  fireEvent.click(button("Kyoto"));
  await waitFor(() => { expect(create.getAttribute("aria-disabled")).toBe("false"); });
  create.focus();
  fireEvent.click(create);
  await waitFor(() => { expect(store.getState().activeSessionId).toBeNull(); });
  expect(document.activeElement).toBe(create);
  expect(create.getAttribute("aria-disabled")).toBe("true");
});

test("controls work without a manager, follow one that mounts later and return its button when they leave", async () => {
  function Page() {
    const [parts, setParts] = useState({ list: false, controls: true });
    return <>
      {parts.controls && <SessionControls />}
      {parts.list && <SessionManager />}
      <button onClick={() => { setParts({ ...parts, list: !parts.list }); }}>Toggle list</button>
      <button onClick={() => { setParts({ ...parts, controls: !parts.controls }); }}>Toggle controls</button>
    </>;
  }
  const { store } = setup(<Page />);
  expect(absent("Sessions")).toBe(true);
  act(() => { store.dispatch({ type: "session/select", sessionId: "a" }); });
  fireEvent.click(button("New chat"));
  await waitFor(() => { expect(store.getState().activeSessionId).toBeNull(); });
  fireEvent.click(button("Toggle list"));
  expect(root().contains(button("Sessions"))).toBe(false);
  fireEvent.click(button("Toggle controls"));
  expect(root().contains(button("Sessions"))).toBe(true);
  expect(root().contains(button("New chat"))).toBe(true);
  fireEvent.click(button("Toggle controls"));
  fireEvent.click(button("Toggle list"));
  expect(absent("Sessions")).toBe(true);
});

test("the list keeps New chat when the controls leave it out", () => {
  setup(<><SessionControls showNewChat={false} /><SessionManager /></>);
  expect(root().contains(button("New chat"))).toBe(true);
  expect(root().contains(button("Sessions"))).toBe(false);
});

test("two providers on one page stay independent", () => {
  render(<>
    <section aria-label="One"><OmniChatProvider config={{ transport }}><SessionControls /><SessionManager /></OmniChatProvider></section>
    <section aria-label="Two"><OmniChatProvider config={{ transport }}><SessionManager /></OmniChatProvider></section>
  </>);
  const [one, two] = ["One", "Two"].map(name => within(screen.getByRole("region", { name })));
  expect(one?.getAllByRole("button", { name: "Sessions" })).toHaveLength(1);
  expect(two?.getAllByRole("button", { name: "Sessions" })).toHaveLength(1);
  fireEvent.click(one?.getByRole("button", { name: "Sessions" }) as HTMLElement);
  expect(one?.queryByRole("searchbox")).toBeNull();
  expect(two?.getByRole("searchbox")).toBeTruthy();
});

test.each([["own button", false], ["SessionControls", true]])("a small container opens a dropdown from its %s", (_, controls) => {
  resize(400);
  const { store } = setup(<>{controls && <SessionControls />}<SessionManager /><button>Outside</button></>);
  const history = button("Sessions");
  expect(root().contains(history)).toBe(!controls);
  expect(history.textContent).toBe("");
  expect(history.getAttribute("aria-haspopup")).toBe("dialog");
  expect(popup()).toBeNull();
  history.focus();
  fireEvent.click(history);
  expect(root().dataset["variant"]).toBe("dropdown");
  // Focusing the search field would open the on-screen keyboard over the list.
  expect(document.activeElement).toBe(popup());

  fireEvent.keyDown(popup() as HTMLElement, { key: "Escape" });
  expect(popup()).toBeNull();
  expect(document.activeElement).toBe(history);
  fireEvent.click(history);
  fireEvent.pointerDown(button("Outside"));
  expect(popup()).toBeNull();
  fireEvent.click(history);
  fireEvent.click(history);
  expect(popup()).toBeNull();
  fireEvent.click(history);
  fireEvent.click(button("Osaka"));
  expect(store.getState().activeSessionId).toBe("b");
  return waitFor(() => { expect(popup()).toBeNull(); });
});

test("Escape closes only the dropdown, a row menu or a rename, also from the history icon", () => {
  resize(400);
  const outer = vi.fn();
  setup(<div onKeyDown={event => { if (!event.defaultPrevented) outer(event.key); }}><SessionControls /><SessionManager /></div>);
  const history = button("Sessions");
  fireEvent.click(history);
  fireEvent.keyDown(document.getElementById(button("Actions for Kyoto").getAttribute("popovertarget") ?? "") as HTMLElement, { key: "Escape" });
  expect(popup()).toBeTruthy();
  fireEvent.keyDown(button("Kyoto"), { key: "F2" });
  fireEvent.keyDown(screen.getByLabelText("Session title"), { key: "Escape" });
  expect(popup()).toBeTruthy();
  history.focus();
  fireEvent.click(history);
  fireEvent.click(history);
  fireEvent.keyDown(history, { key: "Escape" });
  expect(popup()).toBeNull();
  expect(outer).not.toHaveBeenCalledWith("Escape");
  fireEvent.keyDown(history, { key: "Escape" });
  expect(outer).toHaveBeenCalledWith("Escape");
});

test("the dropdown and the sidebar remember their own state", async () => {
  resize(400);
  setup(<><SessionControls /><SessionManager /></>);
  fireEvent.click(button("Sessions"));
  fireEvent.click(button("Kyoto"));
  await waitFor(() => { expect(popup()).toBeNull(); });
  resize(1024);
  expect(button("Sessions").getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("searchbox")).toBeTruthy();
  resize(400);
  expect(screen.queryByRole("searchbox")).toBeNull();
});

test("a closed list alone shrinks to its icon", () => {
  setup(<SessionManager />);
  const history = button("Sessions");
  expect(history.textContent).toBe("Sessions");
  expect(root().dataset["open"]).toBe("true");
  fireEvent.click(history);
  expect(history.textContent).toBe("");
  expect(root().dataset["open"]).toBe("false");
  expect([...root().children]).toEqual([history]);
});

test("the panel variant is always in place, without a button, and reports a chosen chat", async () => {
  resize(280);
  const change = vi.fn();
  const { store } = setup(<><SessionControls /><SessionManager variant="panel" onOpenChange={change} /></>);
  expect(absent("Sessions")).toBe(true);
  expect(button("New chat")).toBeTruthy();
  expect(popup()).toBeNull();
  expect(root().dataset["variant"]).toBe("panel");
  fireEvent.click(button("Osaka"));
  await waitFor(() => { expect(change).toHaveBeenCalledExactlyOnceWith(false); });
  expect(store.getState().activeSessionId).toBe("b");
  expect(screen.getByRole("searchbox")).toBeTruthy();
});

function Controlled({ controls = false, ...props }: SessionManagerProps & { controls?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button onClick={() => { setOpen(!open); }}>My trips</button>
    {controls && <SessionControls />}
    <SessionManager {...props} open={open} onOpenChange={setOpen} />
    <output>{open ? "open" : "closed"}</output>
  </>;
}

test("a controlled list follows the host's button and closes in a small container after a choice", async () => {
  const { store } = setup(<Controlled />);
  expect(absent("Sessions")).toBe(true);
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(button("My trips"));
  fireEvent.click(button("Kyoto"));
  await waitFor(() => { expect(store.getState().activeSessionId).toBe("a"); });
  expect(screen.getByText("open")).toBeTruthy();
  resize(400);
  // Nothing marks where a dropdown would belong.
  expect(root().dataset["variant"]).toBe("drawer");
  expect(popup()).toBeTruthy();
  fireEvent.click(button("Osaka"));
  await screen.findByText("closed");
  expect(popup()).toBeNull();
});

test("SessionControls drive a controlled list and take focus back from its drawer", () => {
  setup(<Controlled controls variant="drawer" />);
  const history = button("Sessions");
  history.focus();
  fireEvent.click(history);
  expect(screen.getByText("open")).toBeTruthy();
  fireEvent.keyDown(popup() as HTMLElement, { key: "Escape" });
  expect(screen.getByText("closed")).toBeTruthy();
  expect(document.activeElement).toBe(history);
});

test("Ctrl+K opens a closed list and finds its search field", async () => {
  setup(<><SessionControls /><SessionManager /></>);
  fireEvent.click(button("Sessions"));
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  await waitFor(() => { expect(document.activeElement).toBe(screen.getByRole("searchbox")); });
});

test("slots and class names reach both icons", () => {
  resize(400);
  const classNames = { newChatButton: "new", sessionsButton: "history" };
  setup(<><SessionControls className="tools" classNames={classNames} components={{
    NewChatButton: (props: ComponentPropsWithRef<"button">) => <button {...props} data-testid="new" />,
    SessionsButton: (props: ComponentPropsWithRef<"button">) => <button {...props} data-testid="history" />,
  }} /><SessionManager /></>);
  expect(screen.getByTestId("new").classList).toContain("new");
  expect(screen.getByTestId("history").closest(".tools")).toBeTruthy();
  fireEvent.click(screen.getByTestId("history"));
  expect(popup()).toBeTruthy();
});

test("separate parts save each reply once and offer the saved chat again", async () => {
  const storage = createMemorySessionAdapter();
  const append = vi.spyOn(storage, "appendMessages");
  const page = () => <OmniChatProvider config={{ transport: { protocol: "custom", async *send() {
    yield { type: "text-delta", partId: "a", delta: "By train" };
    yield await Promise.resolve({ type: "run-finished" as const });
  } }, sessionStorage: storage }}>
    <SessionControls /><SessionManager /><ChatManager />
  </OmniChatProvider>;
  const view = render(page());
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Go to Kyoto" } });
  fireEvent.click(button("Send"));
  await screen.findByText("By train");
  await waitFor(() => { expect(append).toHaveBeenCalledTimes(1); });
  view.unmount();
  render(page());
  fireEvent.click(await screen.findByRole("button", { name: "Go to Kyoto" }));
  expect(await screen.findByText("By train")).toBeTruthy();
  expect(append).toHaveBeenCalledTimes(1);
});

/** Answers "Answer 1", "Answer 2", …, and "Autumn trip" when asked for a title. */
function agent() {
  let replies = 0;
  const reply: TransportAdapter = { protocol: "custom", async *send({ threadId }) {
    const delta = threadId.startsWith("title_") ? "Autumn trip" : "Answer " + String(++replies);
    yield { type: "text-delta", partId: "a", delta };
    yield await Promise.resolve({ type: "run-finished" as const });
  } };
  return reply;
}

async function ask(text: string, answer: string) {
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(button("Send"));
  await screen.findByText(answer);
}

test("separate parts offer Retry after a failed save and name the chat", async () => {
  const storage = createMemorySessionAdapter();
  const append = vi.spyOn(storage, "appendMessages").mockRejectedValueOnce(new Error("private error"));
  render(<OmniChatProvider config={{ transport: agent(), sessionStorage: storage, generateTitle: true }}>
    <SessionControls /><SessionManager /><ChatManager />
  </OmniChatProvider>);
  await ask("Go to Kyoto", "Answer 1");
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Autumn trip" });
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Retry" })).toBeNull(); });
  expect(append).toHaveBeenCalledTimes(2);
  const [saved] = (await storage.list({ limit: 5 })).sessions;
  expect(saved?.title).toBe("Autumn trip");
  expect((await storage.get(saved?.id ?? ""))?.messages).toHaveLength(2);
  expect(document.body.textContent).not.toContain("private error");
});

test("separate parts load a chat again after newer ones took its place in memory", async () => {
  const storage = createMemorySessionAdapter();
  const get = vi.spyOn(storage, "get");
  render(<OmniChatProvider config={{ transport: agent(), sessionStorage: storage }}>
    <SessionControls /><SessionManager /><ChatManager />
  </OmniChatProvider>);
  for (let trip = 1; trip <= 6; trip++) {
    await ask("Trip " + String(trip), "Answer " + String(trip));
    await waitFor(() => { expect(button("New chat").getAttribute("aria-disabled")).toBe("false"); });
    fireEvent.click(button("New chat"));
    await waitFor(() => { expect(screen.queryByRole("article")).toBeNull(); });
  }
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(button("Trip 1"));
  expect(await screen.findByText("Answer 1")).toBeTruthy();
  expect(get).toHaveBeenCalledTimes(1);
});

test("an app that saves replies itself is left alone", async () => {
  const storage = createMemorySessionAdapter();
  const append = vi.spyOn(storage, "appendMessages");
  render(<OmniChatProvider config={{ transport: agent(), generateTitle: true }}>
    <SessionManager storage={storage} /><ChatManager />
  </OmniChatProvider>);
  await ask("Go to Kyoto", "Answer 1");
  await screen.findByRole("button", { name: "Send" });
  // Long enough for a save or a title request to have started.
  await act(() => new Promise<void>(resolve => { setTimeout(resolve, 20); }));
  expect(append).not.toHaveBeenCalled();
  expect(absent("Autumn trip")).toBe(true);
});
