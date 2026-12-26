import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ChatManager, Composer, MessageItem, OmniChatProvider, ReasoningBlock, useChatStore, useToolAction, type ChatManagerProps } from "../../../src";
import { createOmniChatStore, getActiveThread, type ModelDefinition, type TransportAdapter, type TransportSendRequest } from "../../../src/core";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const model: ModelDefinition = {
  id: "demo", provider: "local", displayName: "Demo", contextWindowTokens: 1024, modalities: ["text", "image"],
  capabilities: { reasoning: true, toolCalling: false, structuredOutputs: false, a2uiCatalogIds: [] },
};

function setup(send?: TransportAdapter["send"], count = 0) {
  const store = createOmniChatStore({ instanceId: "test", models: [model] });
  const requests: TransportSendRequest[] = [];
  const transport: TransportAdapter = { protocol: "custom", send: send ?? (async function* (request) {
    requests.push(request);
    yield { type: "reasoning-delta", delta: "Checking" };
    yield { type: "text-delta", partId: "answer", delta: "Answer " + String(requests.length) };
    yield await Promise.resolve({ type: "run-finished" as const });
  }) };
  if (count) {
    store.dispatch({ type: "session/upsert", session: { id: "test", title: "Test", tags: [], pinned: false,
      archived: false, createdAtMs: 0, updatedAtMs: 0, modelId: model.id, modelParameters: {} } });
    for (let i = 1; i <= count; i++) store.dispatch({ type: "message/append", message: {
      id: String(i), sessionId: "test", parentId: i === 1 ? null : String(i - 1), role: "user", createdAtMs: i,
      parts: [{ id: "t", type: "text", text: "Message " + String(i), isStreaming: false }],
    } });
  }
  const chat = (props: ChatManagerProps = {}) =>
    <OmniChatProvider store={store} config={{ transport }}><ChatManager {...props} /></OmniChatProvider>;
  const view = render(chat());
  const restrict = (acceptedFileTypes: readonly string[] | string) => { view.rerender(chat({ acceptedFileTypes })); };
  const customize = (props: ChatManagerProps) => { view.rerender(chat(props)); };
  return { store, requests, view, restrict, customize, thread: () => getActiveThread(store.getState()) };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const message = () => screen.getByRole("textbox", { name: "Message" });
function submit(text: string) {
  fireEvent.change(message(), { target: { value: text } });
  fireEvent.click(button("Send"));
}
/** Text shows before the reply ends. Until then "Send" is "Stop" and the message buttons are disabled. */
const replied = () => waitFor(() => {
  expect(screen.getAllByRole("button", { name: "Regenerate" }).at(-1)?.hasAttribute("disabled")).toBe(false);
});

test("the pencil keeps its accessible name with or without visible Edit text", () => {
  const { customize } = setup(undefined, 1);
  expect(button("Edit").textContent).toBe("");
  expect(button("Edit").querySelector('svg[aria-hidden="true"]')).toBeTruthy();
  customize({ showEditLabel: true });
  expect(button("Edit").textContent).toBe("Edit");
  expect(button("Edit").querySelector("svg")).toBeTruthy();
  fireEvent.click(button("Edit"));
  expect(screen.getByLabelText<HTMLTextAreaElement>("Edit message").value).toBe("Message 1");
});

test("copy uses only the selected message text and recovers from clipboard denial", async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error("private")).mockResolvedValue(undefined);
  setup();
  submit("First");
  await screen.findByText("Answer 1");
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  try {
    const copy = (name: string) => within(screen.getByRole("article", { name })).getByRole("button", { name: "Copy" });
    fireEvent.click(copy("You"));
    await screen.findByText("Copy failed");
    expect(screen.queryByText(/private/)).toBeNull();
    fireEvent.click(copy("You"));
    await screen.findByLabelText("Copied");
    fireEvent.click(copy("Assistant"));
    expect(writeText.mock.calls).toEqual([["First"], ["First"], ["Answer 1"]]);
    await waitFor(() => { expect(screen.getAllByLabelText("Copied")).toHaveLength(2); });
  } finally {
    vi.unstubAllGlobals();
  }
});

test("only user messages offer editing even when the Edit label is enabled", async () => {
  const { customize } = setup();
  submit("First");
  await screen.findByText("Answer 1");
  customize({ showEditLabel: true });
  const reply = within(screen.getByRole("article", { name: "Assistant" }));
  expect(reply.queryByRole("button", { name: "Edit" })).toBeNull();
  expect(reply.getByRole("button", { name: "Copy" })).toBeDefined();
  expect(reply.getByRole("button", { name: "Regenerate" })).toBeDefined();
  expect(button("Edit").textContent).toBe("Edit");
});

const board = { version: "1.0", createSurface: {
  surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Platform six" }],
} };

test.each([true, false])("a selected tool result splits reused text IDs with streaming %s", async streaming => {
  const { customize, thread, store } = setup(async function* () {
    yield { type: "tool-call", payload: { type: "input-available", toolCallId: "t", toolName: "lookup", input: {} } };
    yield { type: "text-delta", partId: "reply", delta: "Before" };
    yield { type: "tool-call", payload: { type: "output-available", toolCallId: "t",
      output: { data: [{ "rail/ui": JSON.stringify([board]) }] } } };
    yield { type: "text-delta", partId: "reply", delta: "After" };
    yield await Promise.resolve({ type: "run-finished" as const });
  });
  customize({ a2ui: { toolName: "lookup", identifier: "/data/0/rail~1ui" }, showToolCalls: false, streaming });
  submit("Train?");
  await screen.findByText("Platform six");
  await waitFor(() => { expect(store.getState().stream.activeMessageId).toBeNull(); });
  expect(thread().at(-1)?.parts.map(part => part.type === "text" ? part.text : part.type))
    .toEqual(["tool-call", "Before", "a2ui-surface", "After"]);
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  try {
    const reply = within(screen.getByRole("article", { name: "Assistant" }));
    fireEvent.click(reply.getByRole("button", { name: "Copy" }));
    await reply.findByLabelText("Copied");
    expect(writeText).toHaveBeenCalledWith("Before\nAfter");
  } finally {
    vi.unstubAllGlobals();
  }
});

test.each([
  [undefined, board], [{ identifier: "ui" }, { ui: board }], [{ toolName: "other" }, board],
  [{ toolName: "lookup" }, "not JSON"], [{ toolName: "lookup", identifier: "missing" }, { ui: board }],
  [{ toolName: "lookup", identifier: "/constructor" }, { constructor: board }],
  [{ toolName: "lookup" }, [board, { version: "1.0", createSurface: {} }]],
] as const)("unselected or invalid tool data stays ordinary output (case %#)", async (a2ui, output) => {
  const { customize, thread, store } = setup(async function* () {
    yield { type: "tool-call", payload: { type: "input-available", toolCallId: "t", toolName: "lookup", input: {} } };
    yield { type: "tool-call", payload: { type: "output-available", toolCallId: "t", output: JSON.stringify(output) } };
    yield { type: "text-delta", partId: "reply", delta: "Done" };
    yield await Promise.resolve({ type: "run-finished" as const });
  });
  customize({ a2ui, showToolCalls: false });
  submit("Train?");
  await screen.findByText("Done");
  expect(thread().at(-1)?.parts.map(part => part.type)).toEqual(["tool-call", "text"]);
  expect(store.getState().toolCallsById.t).toMatchObject({ status: "output-available", output: JSON.stringify(output) });
});

test.each([true, false])("tools stay between the text they separate with streaming %s", async streaming => {
  const { customize, thread } = setup(async function* () {
    yield { type: "reasoning-delta", delta: "Comparing trains" };
    for (const name of ["Routes", "Fares", "Platform"]) {
      yield { type: "tool-call", payload: { type: "input-available", toolCallId: name, toolName: name, input: {} } };
      yield { type: "tool-call", payload: { type: "output-available", toolCallId: name, output: "OK" } };
      if (name === "Routes") continue;
      yield { type: "text-delta", partId: "reply", delta: name === "Fares" ? "Take the" : "Use the" };
      yield { type: "text-delta", partId: "reply", delta: name === "Fares" ? " express." : " west stairs." };
    }
    yield await Promise.resolve({ type: "run-finished" as const });
  });
  customize({ streaming, components: {
    ToolActivity: ({ calls }) => <div data-section>{calls.map(call => call.toolName).join(", ")}</div>,
    ReasoningBlock: () => <div data-section>Thought</div>,
    MessageText: ({ part }) => <div data-section>{part.text}</div>,
  } });
  submit("Train?");
  await waitFor(() => { expect((button("Regenerate") as HTMLButtonElement).disabled).toBe(false); });
  const reply = screen.getByRole("article", { name: "Assistant" });
  expect(Array.from(reply.querySelectorAll("[data-section]"), el => el.textContent)).toEqual([
    "Thought", "Routes, Fares", "Take the express.", "Platform", "Use the west stairs.",
  ]);
  expect(thread().at(-1)?.parts.map(part => part.type)).toEqual([
    "reasoning", "tool-call", "tool-call", "text", "tool-call", "text",
  ]);
  customize({ showToolCalls: false });
  expect(reply.textContent).toContain("Take the express.");
  expect(reply.textContent).toContain("Use the west stairs.");
  expect(reply.textContent).not.toContain("Platform");
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  try {
    fireEvent.click(within(reply).getByRole("button", { name: "Copy" }));
    await within(reply).findByLabelText("Copied");
    expect(writeText).toHaveBeenCalledWith("Take the express.\nUse the west stairs.");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("hosts can hide and restyle tool activity independently of thoughts and replies", async () => {
  const { customize, store } = setup(async function* () {
    yield { type: "reasoning-delta", delta: "Checking options" };
    yield { type: "tool-call", payload: { type: "input-available", toolCallId: "t", toolName: "departures", input: { station: "Harbour" } } };
    yield { type: "tool-call", payload: { type: "output-available", toolCallId: "t", output: "Express" } };
    yield { type: "text-delta", partId: "reply", delta: "Track six" };
    yield await Promise.resolve({ type: "run-finished" as const });
  });
  customize({ showToolCalls: false });
  submit("Departures?");
  await screen.findByText("Track six");
  await replied();
  expect(store.getState().toolCallsById.t?.status).toBe("output-available");
  expect(screen.queryByText("departures")).toBeNull();
  fireEvent.click(button(/Thought for/));
  expect(screen.getByText("Checking options")).toBeTruthy();
  customize({
    showToolCalls: true,
    classNames: { toolActivity: "rail-activity" },
    components: { ToolActivity: ({ calls, children, className, streaming }) =>
      <section className={className}>{streaming ? "Working" : "Done"} ({calls.length}){children}</section> },
    toolCallConfig: { defaults: { showRawArguments: false }, slots: {
      OutputViewer: ({ output }) => <strong>{output === "Express" ? "Express result" : "Unknown"}</strong>,
    } },
  });
  expect(screen.getByText("Done (1)").closest(".rail-activity")).toBeTruthy();
  expect(screen.getByText("Express result")).toBeTruthy();
  expect(screen.queryByText(/Harbour/)).toBeNull();
  expect(button(/Thought for/).getAttribute("aria-expanded")).toBe("true");
  customize({ showToolCalls: false });
  expect(screen.queryByText("Express result")).toBeNull();
  expect(screen.getByText("Track six")).toBeTruthy();
  expect(button(/Thought for/).getAttribute("aria-expanded")).toBe("true");
});

test("chat maps reach nested messages, the inline model picker and the composer without losing a draft", async () => {
  const { customize, requests } = setup();
  fireEvent.change(message(), { target: { value: "Keep this draft" } });
  customize({
    modelSelector: true,
    components: {
      ChatHeader: function Header({ className }) {
        const session = useChatStore(state => state.activeSessionId);
        return <h2 className={className}>{session ? "Current chat" : "Draft"}</h2>;
      },
      EmptyState: () => <>Ask a question</>,
      MessageAvatar: ({ message }) => <span>{message.role} avatar</span>,
      MessageText: ({ part, className }) => <em className={className}>{part.text}</em>,
      ComposerToolbar: props => <div {...props} aria-label="Tools" role="group" />,
      ModelTrigger: () => <>Pick a model</>,
      SendButton: props => <button {...props}>Submit question</button>,
    },
    classNames: { chatManager: "chat", chatHeader: "heading", messageList: "history", messageItem: "bubble",
      messageText: "copy", composer: "draft", composerToolbar: "tools", sendButton: "submit", modelTrigger: "picker" },
  });
  expect(screen.getByText("Draft").closest(".chat .heading")).toBeTruthy();
  expect(screen.getByText("Ask a question").closest(".history")).toBeTruthy();
  expect(button("Pick a model").className).toBe("picker");
  expect(screen.getByText("Submit question").closest(".draft .tools .submit")).toBeTruthy();
  fireEvent.click(button("Send"));
  await screen.findByText("Answer 1");
  expect(requests).toHaveLength(1);
  expect(screen.getByText("Keep this draft").closest(".bubble .copy")).toBeTruthy();
  expect(screen.getByText("assistant avatar")).toBeDefined();
  expect(screen.getByText("Current chat")).toBeDefined();
});

test("a broken message slot stays isolated and recovers when replaced", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const { customize } = setup(undefined, 2);
  customize({ components: { MessageText: ({ part }) => {
    if (part.text === "Message 1") throw new Error("Broken custom view");
    return <span>{part.text}</span>;
  } } });
  expect(screen.getByRole("alert").textContent).toContain("Could not display");
  expect(screen.getByText("Message 2")).toBeDefined();
  expect(message()).toBeDefined();
  customize({ components: {} });
  expect(screen.getByText("Message 1")).toBeDefined();
});

test("whole component replacements can delegate to standalone components and preserve virtualized row IDs", () => {
  mockViewport();
  const { customize } = setup(undefined, 110);
  customize({ components: {
    MessageItem: ({ messageId }) => <MessageItem messageId={messageId} classNames={{ messageItem: "custom" }}
      components={{ MessageHeader: () => <>Entry {messageId}</> }} />,
    Composer: () => <Composer components={{ ComposerInput: props => <textarea {...props} placeholder="Custom prompt" /> }}
      classNames={{ composerInput: "prompt" }} />,
  } });
  expect(screen.getByText("Entry 1").closest(".custom")).toBeTruthy();
  expect(screen.getByPlaceholderText("Custom prompt").className).toBe("prompt");
});

test("the thinking line rounds its time to what a reader needs", () => {
  const part = { type: "reasoning", id: "r", text: "Compared two trains", status: "complete", startedAtMs: 0 } as const;
  const view = render(<ReasoningBlock part={{ ...part, durationMs: null }} />);
  expect(button("Thought")).toBeTruthy();
  for (const [durationMs, name] of [[0, "a moment"], [999.6, "a moment"], [1000, "1 s"], [4040, "4 s"], [75_000, "1 min 15 s"]] as const) {
    view.rerender(<ReasoningBlock part={{ ...part, durationMs }} />);
    expect(button("Thought for " + name)).toBeTruthy();
  }
});

test("editing and regenerating fork the active thread without leaking hidden reasoning or later turns", async () => {
  const { requests, thread, customize } = setup();
  submit("First");
  await screen.findByText("Answer 1");
  await replied();
  expect(requests[0]?.streaming).toBeUndefined();
  customize({ streaming: false });
  const thought = button(/^Thought for (a moment|[\d.]+ s)/);
  expect(thought.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(thought);
  expect(thought.getAttribute("aria-expanded")).toBe("true");
  submit("Second");
  await screen.findByText("Answer 2");
  await replied();
  expect(requests[1]?.messages.map(m => m.content)).toEqual(["First", "Answer 1", "Second"]);
  const original = thread();
  const [edit] = screen.getAllByRole("button", { name: "Edit" });
  if (!edit) throw new Error("Missing edit control");
  fireEvent.click(edit);
  fireEvent.change(screen.getByLabelText("Edit message"), { target: { value: "Updated" } });
  fireEvent.click(button("Save and send"));
  await screen.findByText("Answer 3");
  await replied();
  expect(requests[2]?.messages.map(m => m.content)).toEqual(["Updated"]);
  fireEvent.click(button("Regenerate"));
  await screen.findByText("Answer 4");
  await replied();
  expect(requests.slice(1).map(request => request.streaming)).toEqual([false, false, false]);
  expect(requests[3]?.messages).toEqual(requests[2]?.messages);
  const [previous] = screen.getAllByRole("button", { name: "Previous branch" });
  if (!previous) throw new Error("Missing branch navigation");
  fireEvent.click(previous);
  expect(thread()).toEqual(original);
  fireEvent.click(button("Next branch"));
  expect(screen.getByText("Answer 4")).toBeTruthy();
});

test("a pending stream can be stopped without submitting twice", async () => {
  const aborted = vi.fn();
  const { store } = setup(async function* (request) {
    await new Promise<void>(resolve => request.signal?.addEventListener("abort", () => { aborted(); resolve(); }));
    yield { type: "run-finished" };
  });
  submit("Hello");
  await act(async () => { await Promise.resolve(); });
  const typing = screen.getByRole("status", { name: "Assistant is typing" });
  expect(typing.textContent).toBe("");
  fireEvent.click(button("Stop"));
  expect(typing.isConnected).toBe(false);
  expect(screen.getByText("No response")).toBeTruthy();
  expect(aborted).toHaveBeenCalledOnce();
  expect(store.getState().stream.status).toBe("idle");
});

test.each([true, false])("the typing dots stay until the reply ends with streaming %s", async streaming => {
  const steps: (() => void)[] = [];
  const pause = () => new Promise<void>(resolve => { steps.push(resolve); });
  const { customize } = setup(async function* () {
    yield { type: "tool-call", payload: { type: "input-available", toolCallId: "a", toolName: "lookup", input: {} } };
    await pause();
    yield { type: "tool-call", payload: { type: "output-available", toolCallId: "a", output: "Platform six" } };
    yield { type: "text-delta", partId: "t", delta: "Looking further" };
    await pause();
    yield { type: "run-finished" };
  });
  customize({ streaming });
  const dots = () => screen.queryAllByRole("status", { name: "Assistant is typing" });
  submit("Trains");
  await screen.findByText("lookup");
  expect(dots()).toHaveLength(1);
  const [first] = dots();
  act(() => { steps[0]?.(); });
  await screen.findByText("Platform six");
  if (streaming) await screen.findByText("Looking further");
  // The same element stays, so a screen reader hears it once.
  expect(dots()).toEqual([first]);
  act(() => { steps[1]?.(); });
  await screen.findByText("Looking further");
  await waitFor(() => { expect(dots()).toHaveLength(0); });
});

test("the typing dots pause while a tool waits for the user", async () => {
  function Booking() {
    useToolAction({ name: "book", parameters: { type: "object" }, requiresApproval: true, execute: () => "Booked" });
    return null;
  }
  const transport: TransportAdapter = { protocol: "custom", async *send() {
    yield { type: "tool-call", payload: { type: "input-available", toolCallId: "b", toolName: "book", input: {} } };
    yield await new Promise<never>(() => undefined);
  } };
  render(<OmniChatProvider config={{ transport }}><Booking /><ChatManager /></OmniChatProvider>);
  submit("Book it");
  await screen.findByText("Needs approval");
  expect(screen.queryByRole("status", { name: "Assistant is typing" })).toBeNull();
  fireEvent.click(button("Approve"));
  await screen.findByRole("status", { name: "Assistant is typing" });
});

test("attachment, voice and model controls opt in independently and preserve the draft", () => {
  const { customize } = setup(undefined, 1);
  const components = { VoiceInput: ({ insertText }: { insertText: (value: string) => void }) =>
    <button type="button" onClick={() => { insertText("train"); }}>Dictate</button> };
  expect(screen.queryByLabelText("Choose attachments")).toBeNull();
  expect(screen.queryByLabelText("Attach files")).toBeNull();
  expect(screen.queryByRole("button", { name: "Demo" })).toBeNull();
  customize({ components, attachments: true });
  expect(button("Attach files")).toBeDefined();
  expect(screen.queryByText("Dictate")).toBeNull();
  customize({ components, attachments: false, acceptedFileTypes: "image/*", voiceInput: true });
  expect(screen.queryByLabelText("Choose attachments")).toBeNull();
  expect(screen.queryByLabelText("Send")).toBeNull();
  fireEvent.click(button("Dictate"));
  expect(screen.getByDisplayValue("train")).toBeDefined();
  customize({ modelSelector: true });
  expect(button("Demo")).toBeDefined();
  expect(screen.queryByText("Dictate")).toBeNull();
  expect(screen.getByDisplayValue("train")).toBeDefined();
});

test("custom model parameters retain scalar types on the next transport request", async () => {
  const { store, requests } = setup(undefined, 1);
  act(() => { store.dispatch({ type: "model/parameters", parameters: { mode: "auto", depth: 0, cache: false } }); });
  submit("Details");
  await screen.findByText("Answer 1");
  expect(requests[0]?.forwardedProps).toEqual({ modelId: "demo", mode: "auto", depth: 0, cache: false });
});

test("reasoning mapping changes only the outgoing request and preserves the selection on regeneration", async () => {
  const { store, customize, requests } = setup(undefined, 1);
  act(() => { store.dispatch({ type: "model/parameters", parameters: { reasoningEffort: "off", temperature: 0 } }); });
  customize({ streaming: false, mapReasoning: (effort, id) => ({
    chat_template_kwargs: { enable_thinking: effort !== "off" }, modelId: "ignored", provider: id,
  }) });
  submit("Mapped");
  await screen.findByText("Answer 1");
  await replied();
  expect(requests[0]?.forwardedProps).toEqual({
    modelId: "demo", temperature: 0, chat_template_kwargs: { enable_thinking: false }, provider: "demo",
  });
  expect(store.getState().models.parameters).toEqual({ reasoningEffort: "off", temperature: 0 });
  customize({ mapReasoning: () => ({}) });
  fireEvent.click(button("Regenerate"));
  await screen.findByText("Answer 2");
  await replied();
  expect(requests[1]?.forwardedProps).toEqual({ modelId: "demo", temperature: 0 });
  customize({});
  submit("Default");
  await screen.findByText("Answer 3");
  expect(requests[2]?.forwardedProps).toEqual({ modelId: "demo", reasoningEffort: "off", temperature: 0 });
});

test("reasoning mapping is skipped when no effort is selected", async () => {
  const { customize, requests } = setup();
  const mapReasoning = vi.fn(() => ({ thinking: true }));
  customize({ mapReasoning });
  submit("Unspecified");
  await screen.findByText("Answer 1");
  expect(mapReasoning).not.toHaveBeenCalled();
  expect(requests[0]?.forwardedProps).not.toHaveProperty("thinking");
});

test("the active model gates uploads and rejects mismatched files even if the picker allows them", async () => {
  const { store, requests, customize } = setup(undefined, 1);
  customize({ attachments: true });
  const input = screen.getByLabelText("Choose attachments");
  const choose = (type: string) => fireEvent.change(input, { target: { files: [new File(["abc"], "map.png", { type })] } });
  choose("audio/wav");
  expect(screen.getByRole("alert").textContent).toMatch(/support/);
  choose("image/png");
  await screen.findByRole("button", { name: "Remove map.png" });
  submit("Details");
  await screen.findByText("Answer 1");
  expect(JSON.stringify(requests[0]?.messages.at(-1))).toContain("YWJj");
  act(() => { store.dispatch({ type: "session/select", sessionId: null }); });
  expect((button("Attach files") as HTMLButtonElement).disabled).toBe(true);
});

test("the picker intersects file rules with the model and rechecks queued attachments", async () => {
  const { restrict, requests } = setup(undefined, 1);
  restrict(["image/png", "application/pdf", " .WebP "]);
  const input = screen.getByLabelText<HTMLInputElement>("Choose attachments");
  expect(input.accept).toBe("image/png,.webp");
  const choose = (name: string, type: string) =>
    fireEvent.change(input, { target: { files: [new File(["abc"], name, { type })] } });
  choose("denied.jpg", "image/jpeg");
  expect(screen.getByRole("alert").textContent).toContain("image/png");
  choose("bad.webp", "audio/wav");
  expect(screen.getByRole("alert")).toBeDefined();
  choose("Map.WEBP", "image/webp");
  await screen.findByRole("button", { name: "Remove Map.WEBP" });
  restrict(".pdf,application/pdf");
  expect(input.disabled).toBe(true);
  submit("Test");
  expect(requests).toHaveLength(0);
  restrict("image/*");
  expect(input.accept).toBe("image/*");
  fireEvent.click(button("Remove Map.WEBP"));
  expect(screen.getByDisplayValue("Test")).toBeDefined();
  restrict([]);
  expect(screen.queryByLabelText("Choose attachments")).toBeNull();
});

test("a text-only model never receives files from earlier turns", async () => {
  const { store, requests } = setup(undefined, 1);
  act(() => {
    store.dispatch({ type: "part/upsert", messageId: "1", part: { id: "img", type: "attachment",
      name: "map.png", url: "data:image/png;base64,YWJj", sizeBytes: 3, mimeType: "image/png" } });
    store.dispatch({ type: "session/upsert", session: { id: "test", title: "Test", tags: [], pinned: false,
      archived: false, createdAtMs: 0, updatedAtMs: 0, modelId: null, modelParameters: {} } });
  });
  submit("Text only");
  await screen.findByText("Answer 1");
  expect(requests[0]?.messages[0]?.content).toBe("Message 1");
});

test("transport failures allow regeneration and keep the prompt", async () => {
  setup(async function* () { yield await Promise.resolve({ type: "error" as const, payload: "private" }); });
  submit("Retry me");
  await waitFor(() => { expect(screen.getByRole("alert").textContent).not.toContain("private"); });
  expect(screen.getByText("Retry me")).toBeTruthy();
  expect((button("Regenerate") as HTMLButtonElement).disabled).toBe(false);
});

function mockViewport() {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(480);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(128);
}

test("only threads over 100 messages use a window of rows", () => {
  mockViewport();
  const { view } = setup(undefined, 100);
  expect(screen.getAllByRole("article")).toHaveLength(100);
  view.unmount();
  setup(undefined, 101);
  expect(document.querySelector("[data-index]")).toBeTruthy();
  expect(screen.getAllByRole("article").length).toBeLessThan(30);
});
