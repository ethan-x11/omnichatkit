import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createRef } from "react";
import { expect, test, vi } from "vitest";
import { ChatManager, OmniChat, OmniChatProvider, useModelSelection, useToolAction, type OmniChatProps } from "../../../src";
import { createAGUIAdapter } from "../../../src/adapters/ag-ui";
import { createMemorySessionAdapter, type TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ forwardedProps }) {
    const name = typeof forwardedProps?.modelId === "string" ? forwardedProps.modelId : "default";
    yield { type: "text-delta", partId: "answer", delta: "Answer from " + name };
    yield await Promise.resolve({ type: "run-finished" as const });
  },
};
const models: OmniChatProps["models"] = ["first", "second"].map(id => ({
  id, displayName: id, provider: "demo", contextWindowTokens: 4096, modalities: ["text"],
  defaultParameters: { temperature: 0.4 },
  capabilities: { reasoning: false, structuredOutputs: false, toolCalling: true, a2uiCatalogIds: [] },
}));

function send(text: string, scope = within(document.body)) {
  fireEvent.change(scope.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(scope.getByRole("button", { name: "Send" }));
}

test("the React 19 ref, theme, slot hooks, model defaults and middleware belong to one chat", async () => {
  const ref = createRef<HTMLDivElement>();
  function Header() { return <strong>{useModelSelection().activeModel?.displayName}</strong>; }
  const onBeforeSend = vi.fn();
  render(<><OmniChat ref={ref} title="Morning" transport={transport} models={models} defaultModelId="second"
    components={{ ChatHeader: Header }} classNames={{ chatManager: "conversation" }}
    middleware={[{ onBeforeSend }]} theme={{ mode: "dark", seed: { accentHue: 210, accentChroma: 0.1 } }} />
    <OmniChat transport={transport} /></>);
  const root = ref.current;
  if (!root) throw new Error("Missing chat ref");
  expect(root.closest("[data-theme=dark]")?.getAttribute("style")).toContain("--oc-seed-h");
  const chat = within(root);
  expect(chat.getByRole("region", { name: "Morning messages" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "Messages" })).toBeTruthy();
  expect(chat.getByText("second").closest(".conversation")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Sessions" })).toBeNull();
  send("Hello", chat);
  await chat.findByText("Answer from second");
  expect(onBeforeSend.mock.calls[0]?.[0]).toMatchObject({ forwardedProps: { modelId: "second", temperature: 0.4 } });
  expect(screen.getAllByText("Start a conversation")).toHaveLength(1);
});

test("storage is lazy, saves completed messages and restores them after remount", async () => {
  const adapter = createMemorySessionAdapter();
  const props = { transport, sessionStorage: adapter, models, defaultModelId: "first" };
  const view = render(<OmniChat {...props} />);
  const list = async () => (await adapter.list({ limit: 5 })).sessions;
  expect(await list()).toHaveLength(0);
  send("Plan a trip");
  await screen.findByText("Answer from first");
  await waitFor(async () => {
    const id = (await list())[0]?.id ?? "";
    expect((await adapter.get(id))?.messages.map(item => item.role)).toEqual(["user", "assistant"]);
  });
  view.unmount();
  render(<OmniChat {...props} />);
  fireEvent.click(await screen.findByRole("button", { name: "Plan a trip" }));
  await screen.findByText("Answer from first");
});

test("a regenerated reply is saved as a sibling and restores with its original branch", async () => {
  const storage = createMemorySessionAdapter();
  let attempt = 0;
  const chat = <OmniChat transport={{ ...transport, async *send() {
    yield { type: "text-delta", partId: "answer", delta: ++attempt === 1 ? "Original guide" : "Updated guide" };
    yield await Promise.resolve({ type: "run-finished" as const });
  } }} sessionStorage={storage} />;
  const view = render(chat);
  send("Rail guide");
  await screen.findByText("Original guide");
  const assistant = within(screen.getByRole("article", { name: "Assistant" }));
  expect(assistant.queryByRole("button", { name: "Edit" })).toBeNull();
  // The text shows before the reply ends, and a click on the disabled button is lost.
  await waitFor(() => { expect(assistant.getByRole("button", { name: "Regenerate" }).hasAttribute("disabled")).toBe(false); });
  fireEvent.click(assistant.getByRole("button", { name: "Regenerate" }));
  await screen.findByText("Updated guide");
  await waitFor(async () => {
    const session = (await storage.list({ limit: 1 })).sessions[0];
    const messages = session && (await storage.get(session.id))?.messages;
    expect(messages?.map(m => m.role)).toEqual(["user", "assistant", "assistant"]);
    expect(messages?.[2]?.parentId).toBe(messages?.[0]?.id);
  });
  view.unmount();
  render(chat);
  fireEvent.click(await screen.findByRole("button", { name: "Rail guide" }));
  await screen.findByText("Updated guide");
  fireEvent.click(screen.getByRole("button", { name: "Previous branch" }));
  await screen.findByText("Original guide");
});

test("a failed create retains the prompt and avoids sending to the transport", async () => {
  const storage = createMemorySessionAdapter();
  vi.spyOn(storage, "create").mockRejectedValueOnce(new Error("private error"));
  const run = vi.fn((request: Parameters<TransportAdapter["send"]>[0]) => transport.send(request));
  render(<OmniChat sessionStorage={storage} transport={{ ...transport, send: run }} sessionVariant="none" />);
  send("Stay here");
  expect((await screen.findByRole("alert")).textContent).not.toContain("private");
  expect(screen.getByDisplayValue("Stay here")).toBeTruthy();
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Answer from default");
});

test("a failed append can be retried without repeating inference", async () => {
  const storage = createMemorySessionAdapter();
  const append = vi.spyOn(storage, "appendMessages").mockRejectedValueOnce(new Error("internal detail"));
  const before = vi.fn();
  render(<OmniChat transport={transport} middleware={[{ onBeforeSend: before }]} sessionStorage={storage} />);
  send("Save this");
  await screen.findByRole("alert");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Message").value).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => { expect(screen.queryByRole("alert")).toBeNull(); });
  expect(append).toHaveBeenCalledTimes(2);
  expect(before).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("button", { name: "Save this" })).toBeTruthy();
});

test("a streamed server tool uses the configured renderer without registering a client action", async () => {
  render(<OmniChat toolRenderers={{ "rail:*": ({ status }) => <strong>Rail lookup {status}</strong> }}
    transport={{ protocol: "custom", async *send() {
      yield { type: "tool-call", payload: { type: "input-available", toolCallId: "lookup", toolName: "rail:find", input: {} } };
      yield { type: "tool-call", payload: { type: "output-available", toolCallId: "lookup", output: "Express" } };
      yield await Promise.resolve({ type: "run-finished" as const });
    } }} />);
  send("Find a train");
  await screen.findByText("Rail lookup output-available");
});

test("an AG-UI tool result renders in the facade alongside native custom events", async () => {
  const card = (surfaceId: string) => ({ version: "1.0", createSurface: {
    surfaceId, components: [{ id: "root", component: "Text", text: "From " + surfaceId }],
  } });
  const frames = [
    { type: "RUN_STARTED" },
    { type: "TOOL_CALL_START", toolCallId: "t", toolCallName: "display" },
    { type: "TOOL_CALL_END", toolCallId: "t" },
    { type: "TOOL_CALL_RESULT", toolCallId: "t", content: JSON.stringify({ ui: card("lookup") }) },
    { type: "CUSTOM", name: "a2ui", value: card("custom") },
    { type: "RUN_FINISHED" },
  ];
  const adapter = createAGUIAdapter({ url: "/agent", fetch: () => Promise.resolve(new Response(
    frames.map(frame => "data: " + JSON.stringify(frame) + "\n\n").join(""),
    { headers: { "content-type": "text/event-stream" } },
  )) });
  render(<OmniChat transport={adapter} a2ui={{ toolName: "display", identifier: "ui" }} showToolCalls={false} />);
  send("Where?");
  await screen.findByText("From lookup");
  await screen.findByText("From custom");
});

test("AG-UI JSON results show as a table, and a surface among them appears once", async () => {
  const card = { version: "1.0", createSurface: {
    surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Platform nine" }],
  } };
  const call = (toolCallId: string, toolCallName: string, value: unknown) => [
    { type: "TOOL_CALL_START", toolCallId, toolCallName },
    { type: "TOOL_CALL_END", toolCallId },
    { type: "TOOL_CALL_RESULT", toolCallId, content: JSON.stringify(value) },
  ];
  const frames = [
    { type: "RUN_STARTED" },
    ...call("t", "findTrains", [{ train: "Express", seats: 4 }, { train: "Local", seats: 9 }]),
    ...call("d", "display", card),
    { type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "All done" },
    { type: "RUN_FINISHED" },
  ];
  const adapter = createAGUIAdapter({ url: "/agent", fetch: () => Promise.resolve(new Response(
    frames.map(frame => "data: " + JSON.stringify(frame) + "\n\n").join(""),
    { headers: { "content-type": "text/event-stream" } },
  )) });
  render(<OmniChatProvider config={{ transport: adapter }}>
    <ChatManager a2ui={{ toolName: "display" }} toolCallConfig={{ defaults: { defaultExpanded: true } }} />
  </OmniChatProvider>);
  send("Find a train");
  await screen.findByText("All done");
  expect(screen.getAllByRole("cell").map(cell => cell.textContent)).toEqual(["Express", "4", "Local", "9"]);
  expect(await screen.findAllByText("Platform nine")).toHaveLength(1);
});

test("AG-UI server tools finish with their results while a browser tool keeps its own", async () => {
  const call = (toolCallId: string, toolCallName: string, args = "") => [
    { type: "TOOL_CALL_START", toolCallId, toolCallName },
    ...(args ? [{ type: "TOOL_CALL_ARGS", toolCallId, delta: args }] : []),
    { type: "TOOL_CALL_END", toolCallId },
  ];
  const runs = [[
    ...call("s", "lookupTrain", '{"city":"Kyoto"}'), { type: "TOOL_CALL_RESULT", toolCallId: "s", content: "Platform six" },
    ...call("n", "clock"), { type: "TOOL_CALL_RESULT", toolCallId: "n", content: "Nine sharp" },
    ...call("c", "reserveSeats"), { type: "TOOL_CALL_RESULT", toolCallId: "c", content: "From the server" },
  ], [{ type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "All done" }]];
  const adapter = createAGUIAdapter({ url: "/agent", fetch: () => Promise.resolve(new Response(
    [...runs.shift() ?? [], { type: "RUN_FINISHED" }].map(frame => "data: " + JSON.stringify(frame) + "\n\n").join(""),
    { headers: { "content-type": "text/event-stream" } },
  )) });
  function Booking() {
    useToolAction({ name: "reserveSeats", parameters: { type: "object" }, execute: () => "Reserved here" });
    return null;
  }
  render(<OmniChatProvider config={{ transport: adapter }}><Booking /><ChatManager /></OmniChatProvider>);
  send("Find a train");
  await screen.findByText("All done");
  for (const result of ["Platform six", "Nine sharp", "Reserved here"]) expect(screen.getByText(result)).toBeTruthy();
  expect(screen.queryByText("From the server")).toBeNull();
  expect(screen.queryByText("Running")).toBeNull();
  expect(screen.getAllByText("Complete")).toHaveLength(3);
});

test.each(["inline", "docked", "modal", "tabs"] as const)("renders streamed %s surfaces", async mode => {
  render(<OmniChat a2uiCanvasMode={mode} transport={{ protocol: "custom", async *send() {
    yield { type: "a2ui", payload: { version: "1.0", createSurface: { surfaceId: "rail",
      components: [{ component: "Text", id: "root", text: "Platform six" }] } } };
    yield await Promise.resolve({ type: "run-finished" as const });
  } }} />);
  send("Where?");
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Next question" } });
  if (mode === "modal") fireEvent.click(await screen.findByRole("button", { name: "Canvas" }));
  const text = await screen.findByText("Platform six");
  expect(screen.getByLabelText<HTMLTextAreaElement>("Message").value).toBe("Next question");
  expect(!!text.closest("article")).toBe(mode === "inline" || mode === "modal");
  if (mode === "tabs") expect(text.closest("[role=tabpanel]")).toBeTruthy();
});

test("the docked pane keeps earlier surfaces above a new one", async () => {
  let turn = 0;
  const surface = (surfaceId: string, label: string) => ({ version: "1.0", createSurface: { surfaceId, components: [
    { component: "TextField", id: "root", label, value: { "@path": "/value" } }] } });
  render(<OmniChat a2uiCanvasMode="docked" transport={{ protocol: "custom", async *send() {
    turn++;
    if (turn < 3) yield { type: "a2ui", payload: surface("s" + String(turn), turn === 1 ? "Name" : "Seat") };
    else yield { type: "a2ui", payload: { version: "1.0", deleteSurface: { surfaceId: "s2" } } };
    yield await Promise.resolve({ type: "run-finished" as const });
  } }} />);
  send("Form");
  const name = await screen.findByLabelText<HTMLInputElement>("Name");
  fireEvent.change(name, { target: { value: "Alex" } });
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Stop" })).toBeNull(); });
  send("Another");
  const seat = await screen.findByLabelText("Seat");
  const pane = screen.getByRole("region", { name: "Canvas" });
  expect(within(pane).getAllByRole("textbox")).toEqual([name, seat]);
  expect(name.value).toBe("Alex");
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Stop" })).toBeNull(); });
  send("Remove it");
  await waitFor(() => { expect(screen.queryByLabelText("Seat")).toBeNull(); });
  expect(screen.getByLabelText("Name")).toBe(name);
});

test("a chat masks saved text while the open conversation keeps it", async () => {
  const storage = createMemorySessionAdapter();
  const mask = (text: string) => text.replaceAll("Secret", "[hidden]");
  render(<OmniChat transport={transport} sessionStorage={storage} middleware={[{ onBeforePersist: input => "messages" in input
    ? { messages: input.messages.map(message => ({ ...message, parts: message.parts.map(part =>
      part.type === "text" ? { ...part, text: mask(part.text) } : part) })) }
    : { session: { ...input.session, ...(input.session.title && { title: mask(input.session.title) }) } } }]} />);
  send("Secret trip");
  await screen.findByText("Answer from default");
  expect(within(screen.getByRole("article", { name: "You" })).getByText("Secret trip")).toBeTruthy();
  await waitFor(async () => {
    const id = (await storage.list({ limit: 1 })).sessions[0]?.id ?? "";
    expect((await storage.get(id))?.messages).toHaveLength(2);
  });
  const row = await screen.findByRole("button", { name: "[hidden] trip" });
  fireEvent.keyDown(row, { key: "F2" });
  fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "Secret plan" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByRole("button", { name: "[hidden] plan" });
  const { sessions } = await storage.list({ limit: 5 });
  expect(JSON.stringify([sessions, await storage.get(sessions[0]?.id ?? "")])).not.toContain("Secret");
});
