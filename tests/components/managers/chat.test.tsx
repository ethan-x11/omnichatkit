import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ChatManager, OmniChatProvider, type ChatManagerProps } from "../../../src";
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
  return { store, requests, view, restrict, thread: () => getActiveThread(store.getState()) };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const message = () => screen.getByRole("textbox", { name: "Message" });
function submit(text: string) {
  fireEvent.change(message(), { target: { value: text } });
  fireEvent.click(button("Send"));
}

test("editing and regenerating fork the active thread without leaking hidden reasoning or later turns", async () => {
  const { requests, thread } = setup();
  submit("First");
  await screen.findByText("Answer 1");
  const thought = button(/Thought for \d+\.\ds/);
  expect(thought.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(thought);
  expect(thought.getAttribute("aria-expanded")).toBe("true");
  submit("Second");
  await screen.findByText("Answer 2");
  expect(requests[1]?.messages.map(m => m.content)).toEqual(["First", "Answer 1", "Second"]);
  const original = thread();
  const [edit] = screen.getAllByRole("button", { name: "Edit" });
  if (!edit) throw new Error("Missing edit control");
  fireEvent.click(edit);
  fireEvent.change(screen.getByLabelText("Edit message"), { target: { value: "Updated" } });
  fireEvent.click(button("Save and send"));
  await screen.findByText("Answer 3");
  expect(requests[2]?.messages.map(m => m.content)).toEqual(["Updated"]);
  fireEvent.click(button("Regenerate"));
  await screen.findByText("Answer 4");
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
  fireEvent.click(button("Stop"));
  expect(aborted).toHaveBeenCalledOnce();
  expect(store.getState().stream.status).toBe("idle");
});

test("the active model gates uploads and rejects mismatched files even if the picker allows them", async () => {
  const { store, requests } = setup(undefined, 1);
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
  const input = screen.getByLabelText<HTMLInputElement>("Choose attachments");
  restrict(["image/png", "application/pdf", " .WebP "]);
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
  expect(input.disabled).toBe(true);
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

test("only threads over 100 messages use a window of rows", () => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(480);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(128);
  const { view } = setup(undefined, 100);
  expect(screen.getAllByRole("article")).toHaveLength(100);
  view.unmount();
  setup(undefined, 101);
  expect(document.querySelector("[data-index]")).toBeTruthy();
  expect(screen.getAllByRole("article").length).toBeLessThan(30);
});
