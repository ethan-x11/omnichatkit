import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentPropsWithRef } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LayoutShell, OmniChat, type OmniChatProps } from "../../../src";
import type { TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "show", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  // An element that stops being a popover is visible again. The shared mock only knows popovers that unmount.
  Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, value(this: HTMLElement) {
    this.style.display = this.dataset["slot"] === "oc-omni-chat" ? "" : "none";
  } });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "show");
  vi.unstubAllGlobals();
});

function resize(width: number) {
  vi.stubGlobal("innerWidth", width);
  fireEvent(window, new Event("resize"));
}

const transport: TransportAdapter = { protocol: "custom", async *send() {
  yield { type: "text-delta", partId: "answer", delta: "Platform 6" };
  yield await Promise.resolve({ type: "run-finished" as const });
} };
const memory = { sessionStorage: { mode: "memory" as const } };
const panels = ["floating", "drawer", "sheet", "inline-drawer", "inline-sheet"] as const;
const heading = () => document.querySelector('[data-slot="oc-layout-heading"]') as HTMLElement;
const label = (item: HTMLElement) => item.getAttribute("aria-label") ?? item.textContent;
const names = () => within(heading()).getAllByRole("button").map(label);
const button = (name: string) => screen.getByRole("button", { name });
const chat = (props: Partial<OmniChatProps> = {}) => <OmniChat transport={transport} title="Trip" showHeader {...props} />;

const list = ["Search sessions", "Sessions", "New chat", "Archived"];
const strip = ["Sessions", "New chat", "Search sessions"];
const side = () => {
  const root = document.querySelector('[data-slot="oc-session-manager"][data-variant="sidebar"]');
  return root && within(root as HTMLElement).getAllByRole("button").map(label);
};

/** The header beside a sidebar, the sidebar, and the header of a chat under 768 px. */
test.each<[string, Partial<OmniChatProps>, string[], string[] | null, string[]]>([
  ["saved sessions", memory, ["Full screen"], list, ["New chat", "Sessions", "Full screen"]],
  ["nothing saved", {}, ["New chat", "Full screen"], null, ["New chat", "Full screen"]],
  ["storage turned off", { sessionStorage: { mode: "disabled" } }, ["New chat", "Full screen"], null, ["New chat", "Full screen"]],
  ["the list hidden", { ...memory, sessionVariant: "none" }, ["New chat", "Full screen"], null, ["New chat", "Full screen"]],
  ["the list in a drawer", { ...memory, sessionVariant: "drawer" }, ["New chat", "Sessions", "Full screen"], null,
    ["New chat", "Sessions", "Full screen"]],
  ["New chat turned off", { ...memory, showNewChat: false }, ["Full screen"], list, ["Sessions", "Full screen"]],
  ["full screen turned off", { ...memory, showFullscreen: false }, [], list, ["New chat", "Sessions"]],
  ["host buttons", { ...memory, headerActions: <button>Help</button> }, ["Help", "Full screen"], list,
    ["Help", "New chat", "Sessions", "Full screen"]],
])("the icons of a chat with %s", (_, props, wide, expected, narrow) => {
  resize(1200);
  const view = render(chat(props));
  if (wide.length) expect(names()).toEqual(wide);
  // Nothing is left for it while the sidebar shows the title.
  else expect(heading()).toBeNull();
  expect(side()).toEqual(expected);
  resize(700);
  expect(names()).toEqual(narrow);
  expect(side()).toBeNull();
  view.unmount();
  for (const display of panels) {
    resize(1200);
    const panel = render(chat({ ...props, display, defaultOpen: true }));
    expect([display, ...names()]).toEqual([display, ...wide, "Close Trip"]);
    expect(side()).toEqual(expected);
    resize(700);
    const full = narrow.filter(name => display !== "floating" || name !== "Full screen");
    expect([display, ...names()]).toEqual([display, ...full, "Close Trip"]);
    panel.unmount();
  }
});

test("the title moves between the sidebar and the header", () => {
  const view = render(chat({ ...memory, subtitle: "Online", icon: <img src="/logo.svg" alt="" />, classNames: { header: "brand" } }));
  const manager = document.querySelector('[data-slot="oc-session-manager"]') as HTMLElement;
  const logo = manager.querySelector("img");
  expect(manager.textContent).toContain("TripOnline");
  expect(heading().textContent).toBe("");
  expect(heading().className).toBe("brand");
  fireEvent.click(button("Sessions"));
  expect(side()).toEqual(strip);
  expect(manager.textContent).toBe("");
  // The logo stays in the strip, above the icons.
  expect(manager.querySelector("img")).toBe(logo);
  expect(logo?.compareDocumentPosition(button("Sessions"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(heading().textContent).toBe("TripOnline");
  expect(heading().querySelector("img")).toBeNull();
  fireEvent.click(button("Sessions"));
  expect(side()).toEqual(list);

  resize(700);
  expect(heading().textContent).toBe("TripOnline");
  expect(heading().querySelector("img")).toBeTruthy();
  view.rerender(chat({ ...memory, showHeader: false }));
  resize(1200);
  expect(manager.textContent).toContain("Sessions");
  expect(manager.textContent).not.toContain("Trip");
  expect(side()).toEqual(list);
});

test("focus stays on the sidebar's button, and a draft survives every width", () => {
  resize(1200);
  render(chat({ ...memory, display: "drawer", defaultOpen: true }));
  const field = screen.getByLabelText("Message");
  fireEvent.change(field, { target: { value: "Half a question" } });
  button("Sessions").focus();
  fireEvent.click(button("Sessions"));
  expect(document.activeElement).toBe(button("Sessions"));
  expect(button("Sessions").getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(button("Sessions"));
  expect(document.activeElement).toBe(button("Sessions"));
  expect(button("Sessions").getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(button("Sessions"));
  // Each width remembers its own state: the dropdown was never opened, and the sidebar stays closed.
  resize(700);
  expect(button("Sessions").getAttribute("aria-haspopup")).toBe("dialog");
  resize(1200);
  expect(side()).toEqual(strip);
  fireEvent.click(button("Full screen"));
  fireEvent.click(button("Exit full screen"));
  expect(screen.getByDisplayValue("Half a question")).toBe(field);
});

test("a running reply survives the sidebar, every width and full screen", async () => {
  let finish = () => {};
  const send = vi.fn(async function* () {
    yield { type: "text-delta" as const, partId: "answer", delta: "Platform" };
    await new Promise<void>(resolve => { finish = resolve; });
    yield { type: "text-delta" as const, partId: "answer", delta: " 6" };
    yield { type: "run-finished" as const };
  });
  resize(1200);
  render(chat({ ...memory, transport: { protocol: "custom", send }, suggestions: ["Which platform?"] }));
  fireEvent.click(button("Which platform?"));
  await screen.findByText("Platform");
  fireEvent.click(button("Sessions"));
  resize(700);
  resize(1200);
  fireEvent.click(button("Full screen"));
  fireEvent.click(button("Sessions"));
  fireEvent.click(button("Exit full screen"));
  expect(button("Stop")).toBeTruthy();
  finish();
  await screen.findByText("Platform 6");
  expect(send).toHaveBeenCalledTimes(1);
});

test("search opens from the sidebar, the strip and Ctrl+K, and Escape puts it away", async () => {
  render(chat({ ...memory, display: "drawer", defaultOpen: true }));
  const box = () => screen.queryByRole("searchbox");
  const opened = () => waitFor(() => { expect(document.activeElement).toBe(box()); });
  expect(box()).toBeNull();
  fireEvent.click(button("Search sessions"));
  await opened();
  fireEvent.change(box() as HTMLElement, { target: { value: "Kyoto" } });
  expect(await screen.findByText("No matching sessions.")).toBeTruthy();
  fireEvent.keyDown(box() as HTMLElement, { key: "Escape" });
  expect(box()).toBeNull();
  expect(document.activeElement).toBe(button("Search sessions"));
  expect(await screen.findByText("Start your first chat.")).toBeTruthy();
  // The same key did not reach the panel.
  expect(screen.getByRole("dialog", { name: "Trip" })).toBeTruthy();

  fireEvent.click(button("Sessions"));
  fireEvent.click(button("Search sessions"));
  await opened();
  expect(button("Sessions").getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(button("Search sessions"));
  expect(box()).toBeNull();
  fireEvent.click(button("Sessions"));
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  await opened();
});

test("the sidebar starts a chat, switches to archived chats and stays open after a choice", async () => {
  render(chat({ ...memory, suggestions: ["Which platform?"] }));
  const create = button("New chat");
  expect(create.getAttribute("aria-disabled")).toBe("true");
  expect(create.getAttribute("aria-current")).toBe("true");
  fireEvent.click(button("Which platform?"));
  await screen.findByText("Platform 6");
  const row = await screen.findByRole("button", { name: "Which platform?" });
  await waitFor(() => { expect(create.getAttribute("aria-disabled")).toBe("false"); });
  expect(create.getAttribute("aria-current")).toBe("false");
  create.focus();
  fireEvent.click(create);
  await waitFor(() => { expect(screen.queryByText("Platform 6")).toBeNull(); });
  expect(document.activeElement).toBe(create);
  fireEvent.click(row);
  await screen.findByText("Platform 6");
  expect(button("Sessions").getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(button("Archived"));
  expect(button("Archived").getAttribute("aria-pressed")).toBe("true");
  expect(await screen.findByText("No archived sessions.")).toBeTruthy();
  expect(screen.getByText("Archived chats")).toBeTruthy();
});

test("leaving full screen from the sidebar returns focus to the header of a small chat", async () => {
  render(chat({ ...memory, display: "floating", defaultOpen: true }));
  // Only a floating chat's own size matters here, not the window's.
  const layout = document.querySelectorAll('[data-slot="oc-layout"]')[1] as HTMLElement;
  let width = 420;
  Object.defineProperty(layout, "clientWidth", { configurable: true, get: () => width });
  fireEvent(window, new Event("resize"));
  expect(names()).toEqual(["New chat", "Sessions", "Full screen", "Close Trip"]);
  width = 1200;
  fireEvent.click(button("Full screen"));
  expect(side()).toEqual(list);
  button("Archived").focus();
  width = 420;
  fireEvent.keyDown(button("Archived"), { key: "Escape" });
  expect(side()).toBeNull();
  await waitFor(() => { expect(document.activeElement).toBe(button("Full screen")); });
});

test("host slots and classes reach the sidebar", () => {
  const SessionsButton = (props: ComponentPropsWithRef<"button">) => <button {...props} data-testid="toggle" />;
  const NewChatButton = (props: ComponentPropsWithRef<"button">) => <button {...props} data-testid="create" />;
  render(chat({ ...memory, classNames: { sessionsButton: "toggle", newChatButton: "create", sessionManager: "side", sessionToolbar: "tools" },
    components: { SessionsButton, NewChatButton } }));
  expect(screen.getByTestId("toggle").classList).toContain("toggle");
  expect(screen.getByTestId("create").classList).toContain("create");
  expect(screen.getByTestId("create").textContent).toBe("New chat");
  expect(screen.getByTestId("create").closest(".side .tools")).toBeTruthy();
  fireEvent.click(screen.getByTestId("toggle"));
  expect(side()).toEqual(strip);
});

test("turning both icons off leaves the header as it was", () => {
  render(chat({ showNewChat: false, showFullscreen: false, showHeader: true }));
  expect(within(heading()).queryAllByRole("button")).toEqual([]);
  expect(heading().children).toHaveLength(1);
});

test("server HTML has the open sidebar and its buttons once", () => {
  const html = renderToString(chat({ ...memory, subtitle: "Online" }));
  expect(html).toContain('data-variant="sidebar" data-open="true"');
  for (const name of list) expect(html.split(`aria-label="${name}"`)).toHaveLength(2);
  expect(html.split("Online")).toHaveLength(2);
  const small = renderToString(chat({ ...memory, sessionVariant: "sheet" }));
  expect(small.split('aria-label="Sessions"')).toHaveLength(2);
  expect(small.split('aria-label="New chat"')).toHaveLength(2);
});

test.each([1200, 700])("server HTML hydrates without a mismatch in a window of %i px", async width => {
  const place = document.body.appendChild(document.createElement("div"));
  const app = chat({ ...memory, subtitle: "Online", icon: <img src="/logo.svg" alt="" /> });
  place.innerHTML = renderToString(app);
  const field = place.querySelector("textarea");
  resize(width);
  const onRecoverableError = vi.fn();
  const root = await act(async () => { await Promise.resolve(); return hydrateRoot(place, app, { onRecoverableError }); });
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(side()).toEqual(width < 768 ? null : list);
  expect(screen.getByLabelText("Message")).toBe(field);
  act(() => { root.unmount(); });
  place.remove();
});

test("a floating chat fills no window it already fills", () => {
  resize(767);
  render(chat({ display: "floating", defaultOpen: true }));
  expect(names()).toEqual(["New chat", "Close Trip"]);
  resize(1024);
  expect(names()).toEqual(["New chat", "Full screen", "Close Trip"]);
});

test.each(panels)("a %s panel fills the window and returns, keeping the draft and the focused control", display => {
  resize(1200);
  render(chat({ ...memory, display, defaultOpen: true }));
  const dialog = screen.getByRole("dialog", { name: "Trip" });
  const layout = dialog.closest('[data-slot="oc-layout"]') as HTMLElement;
  const modal = String(!display.startsWith("inline") && display !== "floating");
  const field = screen.getByLabelText("Message");
  fireEvent.change(field, { target: { value: "Half a question" } });
  expect(dialog.getAttribute("aria-modal")).toBe(modal);
  expect(layout.dataset["full"]).toBeUndefined();

  button("Full screen").focus();
  fireEvent.click(button("Full screen"));
  expect(layout.dataset["full"]).toBe("true");
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(document.activeElement).toBe(button("Exit full screen"));
  expect(screen.getByDisplayValue("Half a question")).toBe(field);

  // Escape while writing restores the size and stays in the message.
  field.focus();
  fireEvent.keyDown(field, { key: "Escape" });
  expect(layout.dataset["full"]).toBeUndefined();
  expect(dialog.getAttribute("aria-modal")).toBe(modal);
  expect(document.activeElement).toBe(field);
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Trip" })).toBeNull();
});

test("the browser's own close request leaves full screen before the panel, and a closed panel reopens at its size", () => {
  render(chat({ display: "sheet", defaultOpen: true }));
  const dialog = screen.getByRole("dialog", { name: "Trip" });
  fireEvent.click(button("Full screen"));
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(button("Full screen")).toBeTruthy();
  fireEvent.click(button("Full screen"));
  fireEvent.click(button("Close Trip"));
  fireEvent.click(button("Open Trip"));
  expect(button("Full screen")).toBeTruthy();
});

test("a host that controls the panel can close it in full screen", () => {
  const props = { display: "floating" as const, open: true };
  const view = render(chat(props));
  fireEvent.click(button("Full screen"));
  view.rerender(chat({ ...props, open: false }));
  view.rerender(chat(props));
  expect(button("Full screen")).toBeTruthy();
});

test("an embedded chat fills the window through the top layer and gives its place back", () => {
  const root = { current: null as HTMLDivElement | null };
  render(<div style={{ transform: "scale(1)", overflow: "hidden" }}>{chat({ ...memory, ref: root })}</div>);
  const node = root.current as HTMLDivElement;
  const show = vi.spyOn(node, "showPopover");
  const hide = vi.spyOn(node, "hidePopover");
  expect(node.getAttribute("role")).toBeNull();
  const field = screen.getByLabelText("Message");
  fireEvent.change(field, { target: { value: "Half a question" } });
  button("Full screen").focus();
  fireEvent.click(button("Full screen"));
  expect(show).toHaveBeenCalledOnce();
  expect(screen.getByRole("dialog", { name: "Trip" })).toBe(node);
  expect(node.getAttribute("aria-modal")).toBe("true");
  expect(node.getAttribute("popover")).toBe("manual");
  expect(node.parentElement?.style.minHeight).toBe("0px");
  expect(document.activeElement).toBe(button("Exit full screen"));
  fireEvent.keyDown(button("Exit full screen"), { key: "Escape" });
  expect(hide).toHaveBeenCalledOnce();
  expect(node.getAttribute("popover")).toBeNull();
  expect(node.getAttribute("role")).toBeNull();
  expect(node.parentElement?.style.minHeight).toBe("");
  expect(document.activeElement).toBe(button("Full screen"));
  expect(screen.getByDisplayValue("Half a question")).toBe(field);
});

test("Escape closes the dropdown, then full screen, then the panel", () => {
  resize(700);
  render(chat({ ...memory, display: "sheet", defaultOpen: true }));
  fireEvent.click(button("Full screen"));
  fireEvent.click(button("Sessions"));
  fireEvent.keyDown(screen.getByRole("dialog", { name: "Sessions" }), { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Sessions" })).toBeNull();
  fireEvent.keyDown(button("Sessions"), { key: "Escape" });
  expect(button("Full screen")).toBeTruthy();
  fireEvent.keyDown(button("Sessions"), { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Trip" })).toBeNull();
});

test("cancelling a message edit does not leave full screen", async () => {
  render(chat({ suggestions: ["Which platform?"] }));
  fireEvent.click(button("Which platform?"));
  await screen.findByText("Platform 6");
  fireEvent.click(button("Full screen"));
  await waitFor(() => { expect(button("Edit").hasAttribute("disabled")).toBe(false); });
  fireEvent.click(button("Edit"));
  fireEvent.keyDown(screen.getByLabelText("Edit message"), { key: "Escape" });
  expect(screen.queryByLabelText("Edit message")).toBeNull();
  expect(button("Exit full screen")).toBeTruthy();
});

test("changing the display leaves full screen", () => {
  const view = render(chat({ defaultOpen: true }));
  fireEvent.click(button("Full screen"));
  view.rerender(chat({ display: "floating", defaultOpen: true }));
  expect(button("Full screen")).toBeTruthy();
  fireEvent.click(button("Full screen"));
  view.rerender(chat({ defaultOpen: true }));
  expect(button("Full screen")).toBeTruthy();
  expect(screen.queryByRole("dialog", { name: "Trip" })).toBeNull();
});

test("LayoutShell has the icon alone, and hosts can replace or remove it", () => {
  const slot = (props: ComponentPropsWithRef<"button">) => <button {...props} data-testid="full" />;
  const view = render(<LayoutShell mode="sheet" title="Help" defaultOpen classNames={{ fullscreenButton: "grow" }}
    components={{ FullscreenButton: slot }}>Body</LayoutShell>);
  expect(names()).toEqual(["Full screen", "Close Help"]);
  expect(screen.getByTestId("full").classList).toContain("grow");
  view.rerender(<LayoutShell mode="sheet" title="Help" defaultOpen showFullscreen={false}>Body</LayoutShell>);
  expect(names()).toEqual(["Close Help"]);
});
