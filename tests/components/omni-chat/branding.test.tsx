import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useLayoutEffect, type ComponentPropsWithRef } from "react";
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from "vitest";
import {
  ChatManager, LayoutShell, OmniChat, OmniChatProvider, useOmniChat, type MessageItemProps, type OmniChatProps,
} from "../../../src";
import { createMemorySessionAdapter, type TransportAdapter, type TransportSendRequest } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "show", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
});
afterEach(() => { Reflect.deleteProperty(HTMLDialogElement.prototype, "show"); });

/** Answers every prompt, and names chats when asked for a title. */
function agent() {
  const requests: TransportSendRequest[] = [];
  const transport: TransportAdapter = {
    protocol: "custom",
    async *send(request) {
      const forTitle = request.threadId.startsWith("title_");
      if (!forTitle) requests.push(request);
      yield { type: "text-delta", partId: "answer", delta: forTitle ? "Seats for tomorrow" : "Answer " + String(requests.length) };
      yield await Promise.resolve({ type: "run-finished" as const });
    },
  };
  return { transport, requests, prompts: () => requests.map(request => request.messages.at(-1)?.content) };
}

/** Holds each reply until released. */
function slowAgent() {
  let finish = () => {};
  const transport: TransportAdapter = {
    protocol: "custom",
    async *send() {
      await new Promise<void>(resolve => { finish = resolve; });
      yield { type: "text-delta", partId: "answer", delta: "Done" };
    },
  };
  return { transport, finish: () => { act(() => { finish(); }); } };
}

const { transport } = agent();
const slot = (name: string) => document.querySelector(`[data-slot="${name}"]`);
const slots = (name: string) => [...document.querySelectorAll(`[data-slot="${name}"]`)];
const type = (value: string) => { fireEvent.change(screen.getByLabelText("Message"), { target: { value } }); };
const added = ["oc-brand-icon", "oc-layout-titles", "oc-header-actions", "oc-suggestions", "oc-disclaimer", "oc-message-avatar"];
const model = (modality: "text" | "image") => ({
  id: modality, displayName: modality, provider: "demo", contextWindowTokens: 4096, modalities: [modality],
  capabilities: { reasoning: false, structuredOutputs: false, toolCalling: true, a2uiCatalogIds: [] },
});

test("chats that set no content props keep their markup", async () => {
  const view = render(<OmniChat transport={transport} title="Trip" />);
  expect([...slot("oc-omni-chat")?.children ?? []].map(node => node.getAttribute("data-slot"))).toEqual(["oc-layout"]);
  expect(slot("oc-empty-chat")?.outerHTML).toBe('<div data-slot="oc-empty-chat">Start a conversation</div>');
  expect(screen.getByPlaceholderText("Write a message…")).toBeTruthy();
  type("Hello");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText(/^Answer/);
  expect(screen.getByRole("article", { name: "You" }).querySelector("strong")).toBeNull();
  expect(screen.getByRole("article", { name: "Assistant" }).querySelector("strong")?.outerHTML).toBe("<strong>Assistant</strong>");
  expect(added.flatMap(slots)).toEqual([]);
  view.unmount();

  render(<OmniChat transport={transport} title="Trip" display="floating" defaultOpen />);
  const heading = slot("oc-layout-heading");
  expect(heading?.attributes).toHaveLength(1);
  expect(heading?.firstElementChild?.outerHTML).toBe("<strong>Trip</strong>");
  expect([...heading?.children ?? []]).toEqual([
    heading?.firstElementChild, slot("oc-header-controls"), screen.getByRole("button", { name: "Close Trip" }),
  ]);
  expect(added.flatMap(slots)).toEqual([]);
});

test.each<[string, Partial<OmniChatProps>, boolean]>([
  ["a title alone", { title: "Trip" }, false],
  ["a sub-header", { subtitle: "Online" }, true],
  ["an icon", { icon: <svg /> }, true],
  ["header buttons", { headerActions: <button>Help</button> }, true],
  ["showHeader", { showHeader: true }, true],
  ["showHeader turned off", { subtitle: "Online", icon: <svg />, showHeader: false }, false],
])("an embedded chat with %s: header %#", (_, props, shown) => {
  render(<OmniChat transport={transport} {...props} />);
  expect(!!slot("oc-layout-heading")).toBe(shown);
  expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
});

test("the embedded header holds the brand and can be toggled without losing a draft", () => {
  const props = { transport, title: "Rail assistant", subtitle: "Usually replies in seconds", icon: <img src="/logo.svg" alt="Logo" />,
    headerActions: <button>Help</button>, classNames: { header: "brand" } };
  const view = render(<OmniChat {...props} />);
  const heading = slot("oc-layout-heading") as HTMLElement;
  expect(heading.className).toBe("brand");
  expect(heading.textContent).toBe("Rail assistantUsually replies in secondsHelp");
  expect(within(heading).getByRole("button", { name: "Help" })).toBeTruthy();
  // The title already names the chat, so the icon is decoration.
  expect(within(heading).queryByRole("img")).toBeNull();
  expect(heading.querySelector("img")).toBeTruthy();
  type("Half a question");
  const field = screen.getByLabelText("Message");
  view.rerender(<OmniChat {...props} showHeader={false} />);
  expect(slot("oc-layout-heading")).toBeNull();
  view.rerender(<OmniChat {...props} />);
  expect(slot("oc-layout-heading")).toBeTruthy();
  expect(screen.getByLabelText("Message")).toBe(field);
  expect(screen.getByDisplayValue("Half a question")).toBe(field);
});

test.each(["floating", "drawer", "sheet", "inline-drawer", "inline-sheet"] as const)(
  "a %s panel shows the brand in one header and on its open button", display => {
    render(<OmniChat transport={transport} display={display} title="Rail assistant" subtitle="Online" showHeader={false}
      icon={<img src="/logo.svg" alt="" />} headerActions={<button>Help</button>} classNames={{ header: "brand" }} />);
    const launch = screen.getByRole("button", { name: "Open Rail assistant" });
    expect(launch.querySelector('[data-slot="oc-brand-icon"] img')).toBeTruthy();
    expect(launch.querySelector("svg")).toBeNull();
    fireEvent.click(launch);
    const headings = slots("oc-layout-heading") as HTMLElement[];
    expect(headings).toHaveLength(1);
    const heading = within(headings[0] as HTMLElement);
    expect(headings[0]?.className).toBe("brand");
    expect(heading.getByText("Online")).toBeTruthy();
    // A hidden copy ahead of the header would strip gradients from an inline SVG logo.
    expect(slots("oc-brand-icon").some(icon => icon.closest("[hidden]"))).toBe(false);
    expect(heading.getAllByRole("button").map(button => button.textContent || button.getAttribute("aria-label")))
      .toEqual(["Help", "New chat", "Full screen", "Close Rail assistant"]);
    expect(screen.getByRole("dialog", { name: "Rail assistant" })).toBeTruthy();
  });

test("a custom trigger wins over the icon, and LayoutShell accepts the header props alone", () => {
  render(<LayoutShell mode="sheet" title="Help" subtitle="Online" icon={<svg data-testid="logo" />} headerActions={<a href="/faq">FAQ</a>}
    headerClassName="brand" trigger={<button>Ask us</button>} defaultOpen>Body</LayoutShell>);
  expect(screen.getByRole("button", { name: "Ask us" }).querySelector("svg")).toBeNull();
  expect(screen.getAllByTestId("logo")).toHaveLength(1);
  expect(slot("oc-layout-heading")?.className).toBe("brand");
  expect(screen.getByRole("link", { name: "FAQ" })).toBeTruthy();
});

test("the welcome screen shows the icon with the given or default text", () => {
  const view = render(<OmniChat transport={transport} icon={<img src="/logo.svg" alt="" />} />);
  expect(slot("oc-empty-chat")?.querySelector("img")).toBeTruthy();
  expect(slot("oc-empty-chat")?.textContent).toBe("Start a conversation");
  view.rerender(<OmniChat transport={transport} classNames={{ emptyState: "hello" }}
    welcome={{ title: "How can I help you?", description: "Ask about trains." }} />);
  expect(slot("oc-empty-chat")?.className).toBe("hello");
  expect(slot("oc-empty-chat")?.querySelector("img")).toBeNull();
  expect(slot("oc-empty-chat")?.textContent).toBe("How can I help you?Ask about trains.");
  view.rerender(<OmniChat transport={transport} welcome={{ description: "Ask about trains." }} />);
  expect(slot("oc-empty-chat")?.textContent).toBe("Start a conversationAsk about trains.");
  view.rerender(<OmniChat transport={transport} welcome={{ title: "Unused" }} components={{ EmptyState: () => <p>Custom</p> }} />);
  expect(screen.getByText("Custom")).toBeTruthy();
  expect(screen.queryByText("Unused")).toBeNull();
});

test("a starter prompt sends once and saves one named session", async () => {
  const { transport, prompts } = agent();
  const storage = createMemorySessionAdapter();
  const create = vi.spyOn(storage, "create");
  render(<OmniChat transport={transport} sessionStorage={storage} generateTitle
    suggestions={["Find a train", { label: "Book a seat", prompt: "Reserve two seats for tomorrow" }]} />);
  const group = screen.getByRole("group", { name: "Suggestions" });
  expect(within(group).getAllByRole("button").map(button => button.textContent)).toEqual(["Find a train", "Book a seat"]);
  const prompt = screen.getByRole("button", { name: "Book a seat" });
  fireEvent.click(prompt);
  fireEvent.click(prompt);
  await screen.findByText("Answer 1");
  expect(prompts()).toEqual(["Reserve two seats for tomorrow"]);
  expect(create).toHaveBeenCalledTimes(1);
  expect(create.mock.calls[0]?.[0].title).toContain("Reserve two seats");
  expect(await screen.findByRole("button", { name: "Seats for tomorrow" })).toBeTruthy();
  await waitFor(async () => {
    const { sessions } = await storage.list({ limit: 5 });
    expect(sessions.map(session => session.title)).toEqual(["Seats for tomorrow"]);
    expect((await storage.get(sessions[0]?.id ?? ""))?.messages).toHaveLength(2);
  });
  expect(screen.queryByRole("group", { name: "Suggestions" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  expect(await screen.findByRole("group", { name: "Suggestions" })).toBeTruthy();
});

test("starter prompts step aside while typing, during a reply and once the chat has messages", async () => {
  const { transport, finish } = slowAgent();
  render(<OmniChat transport={transport} suggestions={["Find a train"]} />);
  const prompt = () => screen.queryByRole("button", { name: "Find a train" });
  type("What about");
  expect(prompt()).toBeNull();
  type("");
  fireEvent.click(prompt() as HTMLElement);
  await screen.findByRole("article", { name: "You" });
  expect(prompt()).toBeNull();
  finish();
  await screen.findByText("Done");
  expect(prompt()).toBeNull();
});

test("a starter prompt includes attached files and stays available after a failed save", async () => {
  const { transport, requests } = agent();
  const storage = createMemorySessionAdapter();
  vi.spyOn(storage, "create").mockRejectedValueOnce(new Error("private error"));
  render(<OmniChat transport={transport} attachments suggestions={["Describe this"]} sessionStorage={storage} sessionVariant="none"
    models={[{ ...model("text"), modalities: ["text", "image"] }]} defaultModelId="text" />);
  fireEvent.change(screen.getByLabelText("Choose attachments"), { target: { files: [new File(["x"], "map.png", { type: "image/png" })] } });
  await screen.findByText("map.png");
  fireEvent.click(screen.getByRole("button", { name: "Describe this" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not send");
  expect(requests).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Describe this" }));
  await screen.findByText("Answer 1");
  expect(requests[0]?.messages).toMatchObject([{ content: [
    { type: "text", text: "Describe this" }, { type: "binary", mimeType: "image/png", filename: "map.png" },
  ] }]);
});

test("prompts and the placeholder follow what the model accepts", () => {
  const props = { transport, attachments: true, suggestions: ["Find a train"], placeholder: "Ask about trains…" };
  const view = render(<OmniChat {...props} models={[model("text")]} defaultModelId="text" />);
  expect(screen.getByPlaceholderText("Ask about trains…")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Find a train" })).toBeTruthy();
  view.unmount();
  render(<OmniChat {...props} models={[model("image")]} defaultModelId="image" />);
  expect(screen.getByPlaceholderText("Attach a file")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Find a train" })).toBeNull();
});

test("names and avatars reach both speakers and their accessible labels", async () => {
  const { transport, finish } = slowAgent();
  render(<OmniChat transport={transport} assistantName="Rail assistant" userName="Sam"
    assistantAvatar={<span>RA</span>} userAvatar={<span>S</span>} suggestions={["Hello"]} classNames={{ messageAvatar: "face" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Hello" }));
  const user = await screen.findByRole("article", { name: "Sam" });
  expect(user.querySelector("strong")?.textContent).toBe("SSam");
  expect(await screen.findByRole("status", { name: "Rail assistant is typing" })).toBeTruthy();
  finish();
  await screen.findByText("Done");
  const reply = screen.getByRole("article", { name: "Rail assistant" });
  expect(reply.querySelector("strong")?.textContent).toBe("RARail assistant");
  const faces = slots("oc-message-avatar");
  expect(faces.map(face => [face.className, face.getAttribute("aria-hidden")])).toEqual([["face", "true"], ["face", "true"]]);
});

test("an empty name, such as one still loading, keeps the default label", async () => {
  render(<OmniChat transport={transport} userName="" suggestions={["Hello"]} />);
  fireEvent.click(screen.getByRole("button", { name: "Hello" }));
  expect((await screen.findByRole("article", { name: "You" })).querySelector("strong")).toBeNull();
});

test("message and composer slots win over the content props", async () => {
  render(<OmniChat transport={transport} userName="Sam" userAvatar={<span>plain</span>} assistantAvatar={<span>plain</span>}
    placeholder="Ask about trains…" suggestions={["Hello"]} classNames={{ suggestions: "starters", suggestion: "starter" }}
    components={{
      MessageAvatar: ({ message }) => <i>{message.role}</i>,
      MessageHeader: ({ message, children }) => <u>{message.role === "user" ? children : "Guide"}</u>,
      ComposerInput: props => <textarea {...props} placeholder="Slot" />,
      Suggestion: (props: ComponentPropsWithRef<"button">) => <button {...props} data-testid="slot" />,
    }} />);
  expect(screen.getByPlaceholderText("Slot")).toBeTruthy();
  const prompt = screen.getByTestId("slot");
  expect(prompt.className).toBe("starter");
  expect(prompt.closest(".starters")).toBe(slot("oc-suggestions"));
  fireEvent.click(prompt);
  await screen.findByText(/^Answer/);
  expect(screen.queryByText("plain")).toBeNull();
  expect(screen.getByRole("article", { name: "Sam" }).querySelector("strong")?.innerHTML).toBe("<i>user</i><u>Sam</u>");
  expect(screen.getByRole("article", { name: "Assistant" }).querySelector("strong")?.innerHTML).toBe("<i>assistant</i><u>Guide</u>");
});

test("the disclaimer sits below the message field and stays there", async () => {
  render(<OmniChat transport={transport} disclaimer={<>AI can make mistakes. <a href="/terms">Terms</a></>}
    classNames={{ disclaimer: "fine-print" }} suggestions={["Hello"]} />);
  const note = slot("oc-disclaimer");
  expect(note?.className).toBe("fine-print");
  expect(note?.parentElement?.lastElementChild).toBe(note);
  fireEvent.click(screen.getByRole("button", { name: "Hello" }));
  await screen.findByText(/^Answer/);
  expect(screen.getByRole("link", { name: "Terms" }).parentElement).toBe(note);
});

test("a custom layout and custom slots receive the same props", async () => {
  const seen: MessageItemProps[] = [];
  render(<OmniChatProvider config={{ transport }}>
    <ChatManager welcome={{ title: "Hi there" }} suggestions={["Hello"]} placeholder="Ask us" disclaimer="Check facts" assistantName="Guide"
      components={{ MessageItem: props => { seen.push(props); return <p>{props.assistantName}</p>; } }} />
  </OmniChatProvider>);
  expect(screen.getByText("Hi there")).toBeTruthy();
  expect(screen.getByPlaceholderText("Ask us")).toBeTruthy();
  expect(screen.getByText("Check facts")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Hello" }));
  expect(await screen.findAllByText("Guide")).toHaveLength(2);
  expect(seen[0]).not.toHaveProperty("welcome");
});

const surface = (surfaceId: string) => ({ version: "1.0" as const, createSurface: { surfaceId,
  components: [{ id: "root", component: "Text", text: "Body of " + surfaceId }] } });
const surfaces: TransportAdapter = {
  protocol: "custom",
  async *send() {
    yield { type: "a2ui", payload: surface("s1") };
    yield { type: "a2ui", payload: surface("s2") };
    yield await Promise.resolve({ type: "run-finished" as const });
  },
};

test("surface titles name canvas tabs and dialogs, and default to the current names", async () => {
  const names: Record<string, string> = { s1: "Timetable", s2: "Seats" };
  const title = (id: string) => names[id] ?? "Details";
  const view = render(<OmniChat transport={surfaces} a2uiCanvasMode="tabs" suggestions={["Go"]} />);
  const tabs = async (...expected: string[]) => {
    await waitFor(() => { expect(screen.getAllByRole("tab").map(tab => tab.textContent)).toEqual(expected); });
  };
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  await tabs("s1", "s2");
  view.rerender(<OmniChat transport={surfaces} a2uiCanvasMode="tabs" suggestions={["Go"]} a2uiSurfaceTitle={title} />);
  await tabs("Timetable", "Seats");
  view.unmount();

  render(<OmniChat transport={surfaces} a2uiCanvasMode="modal" suggestions={["Go"]} a2uiSurfaceTitle={title} />);
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  fireEvent.click(await screen.findByRole("button", { name: "Seats" }));
  expect(screen.getByRole("dialog", { name: "Seats" }).textContent).toContain("Body of s2");
  expect(screen.getByRole("button", { name: "Timetable" })).toBeTruthy();
});

test("an inline surface title function does not resubscribe the surfaces", async () => {
  let subscribe: MockInstance | undefined;
  function Header() {
    const { processor } = useOmniChat();
    useLayoutEffect(() => {
      const spy = vi.spyOn(processor, "subscribe");
      subscribe = spy;
      return () => { spy.mockRestore(); };
    }, [processor]);
    return null;
  }
  const components = { ChatHeader: Header };
  const chat = (suffix: string) => <OmniChat transport={surfaces} a2uiCanvasMode="tabs" suggestions={["Go"]} components={components}
    a2uiSurfaceTitle={id => id + suffix} />;
  const view = render(chat(" first"));
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  await screen.findByRole("tab", { name: "s2 first" });
  expect(subscribe).toHaveBeenCalled();
  subscribe?.mockClear();
  view.rerender(chat(" second"));
  expect(screen.getByRole("tab", { name: "s2 second" })).toBeTruthy();
  expect(subscribe).not.toHaveBeenCalled();
});
