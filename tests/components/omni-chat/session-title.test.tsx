import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { OmniChat, type OmniChatProps } from "../../../src";
import { createMemorySessionAdapter, type TransportAdapter, type TransportSendRequest } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

type Answer = string | Error | Promise<string>;

/** Replies to the chat with "Answer 1", "Answer 2", and to title requests with `titles`. */
function agent(...titles: Answer[]) {
  const chats: TransportSendRequest[] = [];
  const asked: TransportSendRequest[] = [];
  const transport: TransportAdapter = {
    protocol: "custom",
    async *send(request) {
      const forTitle = request.threadId.startsWith("title_");
      (forTitle ? asked : chats).push(request);
      const answer = forTitle ? await (titles[asked.length - 1] ?? "") : "Answer " + String(chats.length);
      if (answer instanceof Error) throw answer;
      for (const delta of answer.match(/[\s\S]{1,7}/g) ?? []) yield { type: "text-delta", partId: "answer", delta };
      yield { type: "run-finished" };
    },
  };
  return { transport, chats, asked };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function send(text: string) {
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

function chat(props: Omit<OmniChatProps, "sessionStorage">) {
  const storage = createMemorySessionAdapter();
  const saved = async () => {
    const session = (await storage.list({ limit: 1 })).sessions[0];
    return { title: session?.title, messages: (await storage.get(session?.id ?? ""))?.messages.length };
  };
  return { storage, saved, ...render(<OmniChat {...props} sessionStorage={storage} />) };
}

const row = (name: string) => screen.findByRole("button", { name });
const settle = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 20); }));

test("the agent names a new chat once, on its own thread and out of sight", async () => {
  const { transport, chats, asked } = agent("Autumn in Kyoto");
  const { saved } = chat({ transport, generateTitle: true, streaming: false });
  send("Plan five days in Kyoto for me");
  await row("Autumn in Kyoto");
  await waitFor(async () => { expect(await saved()).toEqual({ title: "Autumn in Kyoto", messages: 2 }); });
  expect(screen.queryByRole("button", { name: "Plan five days in Kyoto for me" })).toBeNull();
  expect(screen.getAllByRole("article")).toHaveLength(2);

  const request = asked[0];
  expect(request).toMatchObject({ streaming: false, messages: [{ role: "user" }] });
  expect(request?.threadId).not.toBe(chats[0]?.threadId);
  expect(request?.messages).toHaveLength(1);
  const content = JSON.stringify(request?.messages);
  expect(content).toContain("3 to 6 words");
  expect(content).toContain("Plan five days in Kyoto for me");
  // The title comes from the user's first message alone.
  expect(content).not.toContain("Answer 1");

  send("And Osaka?");
  await screen.findByText("Answer 2");
  await waitFor(async () => { expect((await saved()).messages).toBe(4); });
  expect(asked).toHaveLength(1);
  expect(JSON.stringify(chats[1]?.messages)).not.toContain("3 to 6 words");
});

test("the title request uses the chat's model and passes through middleware", async () => {
  const { transport, asked } = agent("Secret garden");
  const models: OmniChatProps["models"] = [{
    id: "small", displayName: "Small", provider: "demo", contextWindowTokens: 4096, modalities: ["text"],
    defaultParameters: { maxTokens: 5 },
    capabilities: { reasoning: false, structuredOutputs: false, toolCalling: true, a2uiCatalogIds: [] },
  }];
  const { saved } = chat({ transport, generateTitle: true, models, defaultModelId: "small", middleware: [{
    onBeforeSend: request => ({ ...request, context: [{ tenant: "one" }] }),
    onBeforePersist: input => "session" in input && input.session.title
      ? { session: { ...input.session, title: input.session.title.replace("Secret", "[hidden]") } } : undefined,
  }] });
  send("Tell me about gardens");
  await row("[hidden] garden");
  expect(asked[0]).toMatchObject({ context: [{ tenant: "one" }], forwardedProps: { modelId: "small" } });
  // A short reply limit must not cut the title.
  expect(asked[0]?.forwardedProps).not.toHaveProperty("maxTokens");
  expect((await saved()).title).toBe("[hidden] garden");
});

test("no title is requested unless the host asks for it", async () => {
  const { transport, chats, asked } = agent("Unwanted");
  const { saved } = chat({ transport });
  send("Hello there");
  await screen.findByText("Answer 1");
  await waitFor(async () => { expect(await saved()).toEqual({ title: "Hello there", messages: 2 }); });
  expect([chats.length, asked.length]).toEqual([1, 0]);
});

test("a title the user typed is kept, even when the agent answers later", async () => {
  const answer = deferred<string>();
  const { transport, asked } = agent(answer.promise);
  const { saved } = chat({ transport, generateTitle: true });
  send("Rail passes");
  await waitFor(() => { expect(asked).toHaveLength(1); });
  await waitFor(async () => { expect((await saved()).messages).toBe(2); });
  fireEvent.keyDown(await row("Rail passes"), { key: "F2" });
  fireEvent.change(screen.getByLabelText("Session title"), { target: { value: "My trip" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await row("My trip");
  answer.resolve("Japan rail passes");
  await settle();
  expect((await saved()).title).toBe("My trip");
  expect(screen.queryByRole("button", { name: "Japan rail passes" })).toBeNull();
});

test.each<[string, Answer]>([
  ["fails", new Error("offline")],
  ["sends nothing", ""],
  ["sends only punctuation", "\"...\""],
  ["chats instead of naming", "I would be happy to help with that! Here are some thoughts about your question on trains."],
])("the first message stays as the title when the agent %s", async (_, answer) => {
  const { transport, asked } = agent(answer);
  const recordMetric = vi.fn();
  const { saved } = chat({ transport, generateTitle: true,
    telemetry: { startSpan: () => ({ end: vi.fn() }), recordMetric } });
  send("Night trains");
  await waitFor(() => { expect(asked).toHaveLength(1); });
  await waitFor(async () => { expect((await saved()).messages).toBe(2); });
  await settle();
  expect((await saved()).title).toBe("Night trains");
  expect(screen.queryByRole("alert")).toBeNull();
  const errors = recordMetric.mock.calls.filter(([name]) => name === "chat.session.title_error");
  expect(errors).toHaveLength(answer instanceof Error ? 1 : 0);
});

test.each([
  ["\"Autumn in Kyoto.\"", "Autumn in Kyoto"],
  ["<think>They want a trip.</think>\n\nTitle: **Autumn in Kyoto**\nHope that helps!", "Autumn in Kyoto"],
  ["Topic: Autumn in Kyoto", "Autumn in Kyoto"],
  ["# «Herbst in Kyoto»", "Herbst in Kyoto"],
  ["京都の秋。", "京都の秋"],
])("the agent's answer %j is cleaned up", async (answer, title) => {
  const { transport } = agent(answer);
  const { saved } = chat({ transport, generateTitle: true });
  send("Trip");
  await row(title);
  expect((await saved()).title).toBe(title);
});

test("a host function can supply the title without asking the agent", async () => {
  const { transport, asked } = agent();
  const generateTitle = vi.fn(() => Promise.resolve("  \"Hamlet\" notes  "));
  chat({ transport, generateTitle });
  send("Who is Horatio?");
  await row("\"Hamlet\" notes");
  expect(generateTitle).toHaveBeenCalledExactlyOnceWith(
    { prompt: "Who is Horatio?", signal: expect.any(AbortSignal) as AbortSignal });
  expect(asked).toHaveLength(0);
});

test("naming a chat never collides with saving the next message", async () => {
  const { transport } = agent("Autumn in Kyoto");
  const { storage, saved } = chat({ transport, generateTitle: true });
  const update = storage.update.bind(storage);
  const gate = deferred<undefined>();
  const slow = vi.spyOn(storage, "update").mockImplementation(async (...args) => { await gate.promise; return update(...args); });
  send("Kyoto");
  await waitFor(() => { expect(slow).toHaveBeenCalled(); });
  send("Osaka");
  await screen.findByText("Answer 2");
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Stop" })).toBeNull(); });
  await settle();
  // The second reply waits to be saved, so a third message must wait too.
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Nara" } });
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
  gate.resolve(undefined);
  await row("Autumn in Kyoto");
  await waitFor(async () => { expect(await saved()).toEqual({ title: "Autumn in Kyoto", messages: 4 }); });
  await waitFor(() => { expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(false); });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a failed reply gets its title after a successful retry", async () => {
  const { transport, asked } = agent("Autumn in Kyoto");
  let failing = true;
  chat({ generateTitle: true, transport: { ...transport, async *send(request) {
    if (failing) throw new Error("offline");
    yield* transport.send(request);
  } } });
  send("Kyoto");
  await screen.findByRole("alert");
  await settle();
  expect(asked).toHaveLength(0);
  failing = false;
  fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
  await row("Autumn in Kyoto");
});

test("a first message without text is not sent for a title", async () => {
  const { transport, chats, asked } = agent("Unwanted");
  const { saved } = chat({ transport, generateTitle: true, attachments: true, models: [{
    id: "eyes", displayName: "Eyes", provider: "demo", contextWindowTokens: 4096, modalities: ["text", "image"],
    capabilities: { reasoning: false, structuredOutputs: false, toolCalling: true, a2uiCatalogIds: [] },
  }], defaultModelId: "eyes" });
  fireEvent.change(screen.getByLabelText("Choose attachments"), { target: { files: [new File(["x"], "map.png", { type: "image/png" })] } });
  await screen.findByRole("button", { name: "Remove map.png" });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(async () => { expect((await saved()).messages).toBe(2); });
  await settle();
  expect([chats.length, asked.length]).toEqual([1, 0]);
  expect((await saved()).title).toBe("New chat");
});

test("a title cut short by an agent error is not saved", async () => {
  const { transport } = agent();
  const { saved } = chat({ generateTitle: true, transport: { ...transport, async *send(request) {
    if (!request.threadId.startsWith("title_")) {
      yield* transport.send(request);
      return;
    }
    yield { type: "text-delta", partId: "answer", delta: "Autumn in" };
    yield await Promise.resolve({ type: "error" as const, payload: { message: "overloaded" } });
  } } });
  send("Kyoto");
  await waitFor(async () => { expect((await saved()).messages).toBe(2); });
  await settle();
  expect((await saved()).title).toBe("Kyoto");
});

test("closing the chat cancels a pending title", async () => {
  const answer = deferred<string>();
  const { transport, asked } = agent(answer.promise);
  const { saved, unmount } = chat({ transport, generateTitle: true });
  send("Kyoto");
  await waitFor(() => { expect(asked).toHaveLength(1); });
  await waitFor(async () => { expect((await saved()).messages).toBe(2); });
  expect(asked[0]?.signal?.aborted).toBe(false);
  unmount();
  expect(asked[0]?.signal?.aborted).toBe(true);
  answer.resolve("Autumn in Kyoto");
  await settle();
  expect((await saved()).title).toBe("Kyoto");
});
