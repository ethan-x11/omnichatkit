import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  A2UICanvas, ChatManager, LayoutShell, OmniChat, OmniChatProvider, SessionManager, type A2UICanvasProps, type OmniChatProps,
} from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { basicCatalog } from "../../../src/a2ui/catalog-basic";
import type { TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "show", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "show");
  vi.unstubAllGlobals();
});

const transport: TransportAdapter = { protocol: "custom", async *send() {
  yield await Promise.resolve({ type: "run-finished" as const });
} };
const config = { transport, sessionStorage: { mode: "memory" as const } };
const displays = ["embedded", "floating", "drawer", "sheet", "inline-drawer", "inline-sheet"] as const;
const own = { className: "own", style: { width: "30rem", "--oc-bg": "ivory" } };

function resize(width: number) {
  vi.stubGlobal("innerWidth", width);
  fireEvent(window, new Event("resize"));
}
const slot = (name: string) => document.querySelector<HTMLElement>("[data-slot=\"" + name + "\"]");
/** Where the class ended up: the slot of each element that has it. */
const places = (name: string) => Array.from(document.querySelectorAll<HTMLElement>("." + name),
  node => node.dataset["slot"] ?? (node.hasAttribute("data-omnichat-root") ? "root" : node.tagName));
function styled(node: HTMLElement | null) {
  expect(node?.style.width).toBe("30rem");
  expect(node?.style.getPropertyValue("--oc-bg")).toBe("ivory");
}

test.each(displays)("className and style of a chat with display %s go on its outermost element", display => {
  const ref = createRef<HTMLDivElement>();
  const view = render(<OmniChat {...config} {...own} ref={ref} display={display} defaultOpen
    theme={{ mode: "dark", seed: { accentHue: 210, accentChroma: 0.1 } }} />);
  const root = view.container.firstElementChild as HTMLElement;
  expect(places("own")).toEqual(["root"]);
  styled(root);
  // The accent of the theme stays beside the host's variables.
  expect(root.style.getPropertyValue("--oc-seed-h")).toBe("210");
  expect(root.dataset["theme"]).toBe("dark");
  expect(ref.current?.dataset["slot"]).toBe("oc-omni-chat");
  expect(ref.current?.parentElement).toBe(root);
});

test("a provider styles its own element, and server markup has the same classes", () => {
  const view = render(<OmniChatProvider config={config} {...own}><ChatManager /></OmniChatProvider>);
  expect(places("own")).toEqual(["root"]);
  styled(view.container.firstElementChild as HTMLElement);
  const markup = renderToString(<OmniChat {...config} {...own} />);
  expect(markup.match(/class="own"/g)).toHaveLength(1);
  expect(markup).toContain("--oc-bg:ivory");
});

test("the chat and the session list take className and style beside their classNames, and className wins", () => {
  render(<OmniChatProvider config={config}>
    <SessionManager {...own} className="own w-80" classNames={{ sessionManager: "list w-64", sessionPanel: "inner" }} />
    <ChatManager {...own} className="own p-8" classNames={{ chatManager: "chat p-2", composer: "field" }} fill />
  </OmniChatProvider>);
  expect(places("own")).toEqual(["oc-session-manager", "oc-chat-manager"]);
  expect(slot("oc-session-manager")?.className).toBe("list own w-80");
  expect(slot("oc-chat-manager")?.className).toBe("chat own p-8");
  styled(slot("oc-session-manager"));
  styled(slot("oc-chat-manager"));
  expect([places("inner"), places("field")]).toEqual([["oc-session-panel"], ["oc-composer"]]);
});

test.each<[NonNullable<OmniChatProps["display"]>, number, string]>([
  ["floating", 1200, "oc-layout-frame"], ["floating", 390, "oc-layout-panel"],
  ["drawer", 1200, "oc-layout-panel"], ["sheet", 390, "oc-layout-panel"],
  ["inline-drawer", 1200, "oc-layout-frame"], ["inline-sheet", 1200, "oc-layout-frame"], ["inline-sheet", 390, "oc-layout-panel"],
])("classNames.panel styles the window of a %s chat at %i px while it is open", (display, width, target) => {
  resize(width);
  const chat = (open: boolean) => <OmniChat {...config} display={display} open={open} classNames={{ panel: "window" }} />;
  const view = render(chat(false));
  // The frame of a closed floating chat is its round button.
  expect(places("window")).toEqual([]);
  view.rerender(chat(true));
  expect(places("window")).toEqual([target]);
  fireEvent.click(screen.queryByRole("button", { name: "Full screen" }) ?? document.body);
  expect(places("window")).toEqual([display === "floating" && width === 390 ? target : "oc-layout-panel"]);
});

test("an embedded chat has no window to style, and LayoutShell takes the same key", () => {
  const view = render(<OmniChat {...config} classNames={{ panel: "window" }} />);
  expect(places("window")).toEqual([]);
  view.unmount();
  render(<LayoutShell mode="sheet" defaultOpen className="own" classNames={{ panel: "window" }}>Chat</LayoutShell>);
  expect([places("own"), places("window")]).toEqual([["oc-layout"], ["oc-layout-panel"]]);
});

function canvas() {
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
  processor.process({ version: "1.0", createSurface: {
    surfaceId: "ticket", components: [{ id: "root", component: "Text", text: "Seat 12A" }] } });
  return processor;
}
const parts = { tabList: "list", tab: "tab", tabPanel: "body", pane: "pane", handle: "grip" };
const ticket = { surfaceId: "ticket", title: "Ticket" };

test.each<[string, Pick<A2UICanvasProps, "mode"> & Record<string, unknown>, string, Partial<Record<keyof typeof parts, string>>]>([
  ["inline", { surfaceId: "ticket" }, "oc-canvas-inline", {}],
  ["tabs", { mode: "tabs", surfaces: [ticket] }, "oc-tabs", { tabList: "oc-tab-list", tab: "oc-tab", tabPanel: "oc-tab-panel" }],
  ["docked", { mode: "docked", surfaceId: "ticket", children: "Host" }, "oc-canvas-dock",
    { pane: "oc-canvas-pane", handle: "oc-canvas-handle" }],
  ["modal", { mode: "modal", surfaceId: "ticket", defaultOpen: true }, "oc-dialog", {}],
])("a canvas with mode %s takes className, style and classNames", (_, mode, root, expected) => {
  const props = { processor: canvas(), ...mode, ...own, classNames: parts } as unknown as A2UICanvasProps;
  render(<A2UICanvas {...props} />);
  expect(places("own")).toEqual([root]);
  styled(slot(root));
  for (const [key, name] of Object.entries(parts)) expect([key, places(name)]).toEqual([key, key in expected ? [expected[key as keyof typeof parts]] : []]);
  expect(screen.getByText("Seat 12A")).toBeTruthy();
});

test("a docked canvas keeps its class and style while its surface is missing", () => {
  render(<A2UICanvas mode="docked" processor={canvas()} surfaceId="later" {...own}>Host</A2UICanvas>);
  expect(places("own")).toEqual(["DIV"]);
  styled(document.querySelector(".own"));
});
