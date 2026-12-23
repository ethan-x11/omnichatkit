import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToolCallView } from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { basicCatalog } from "../../../src/a2ui/catalog-basic";
import type { JsonValue, ToolCallRecord } from "../../../src/core";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const base = { id: "tool", toolName: "lookup", messageId: "m" };
const streaming = (argsText: string): ToolCallRecord => ({ ...base, status: "input-streaming", argsText });
const result = (output: JsonValue) => ({ ...base, args: {}, status: "output-available", output } as const);
const button = (name: RegExp) => screen.getByRole("button", { name });
const output = () => screen.getByRole("region", { name: "Result" });

test("partial JSON stays literal, then becomes a collapsible tree with a duration and title", () => {
  const view = render(<ToolCallView call={streaming('{"from":')} />);
  expect(screen.getByText('{"from":')).toBeTruthy();
  fireEvent.click(button(/lookup/));
  expect(button(/lookup/).getAttribute("aria-expanded")).toBe("false");
  view.rerender(<ToolCallView title="Look up" call={{
    ...base, status: "input-available", args: { from: { stop: "Central" } }, durationMs: 340,
  }} />);
  expect(screen.queryByRole("region", { name: "Arguments" })).toBeNull();
  fireEvent.click(button(/Look up/));
  expect(screen.getByText("340ms")).toBeTruthy();
  expect(screen.queryByText('{"from":')).toBeNull();
  fireEvent.click(button(/from/));
  expect(screen.getByText('"Central"')).toBeTruthy();
  fireEvent.click(button(/from/));
  expect(screen.queryByText('"Central"')).toBeNull();
});

test("the 32 KiB UTF-8 limit preserves whole characters, copies everything and resets for a new call", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const prefix = "x".repeat(32767);
  const view = render(<ToolCallView call={streaming(prefix + "x")} />);
  expect(screen.queryByText(/Expand full/)).toBeNull();
  const text = prefix + "🚂";
  view.rerender(<ToolCallView call={streaming(text)} />);
  expect(view.container.querySelector("pre")?.textContent).toBe(prefix);
  fireEvent.click(button(/Copy arguments/));
  expect(writeText).toHaveBeenCalledWith(text);
  expect(await screen.findByText("Copied")).toBeTruthy();
  fireEvent.click(button(/Expand full payload \(33 KB\)/));
  expect(view.container.querySelector("pre")?.textContent).toBe(text);
  view.rerender(<ToolCallView call={{ ...result(null), args: { text }, id: "other" }} />);
  expect(view.container.textContent).not.toContain("🚂");
  fireEvent.click(button(/Expand full/));
  expect(view.container.textContent).toContain("🚂");
});

test("copy denial is recoverable without revealing exception details", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("private")) } });
  render(<ToolCallView call={result(false)} />);
  fireEvent.click(button(/Copy arguments/));
  expect(await screen.findByText(/Copy failed/)).toBeTruthy();
  expect(screen.queryByText(/private/)).toBeNull();
});

test("errors, denial and cancellation preserve plain-text explanations", () => {
  const view = render(<ToolCallView call={{ ...base, args: {}, status: "output-error",
    error: { message: "<b>Offline</b>", code: "network", recoverable: true } }} />);
  expect(screen.getByRole("alert").textContent).toContain("<b>Offline</b>");
  for (const status of ["denied", "cancelled"] as const) {
    view.rerender(<ToolCallView call={{ ...base, args: {}, status, reason: "Unavailable" }} />);
    expect(screen.getByText("Unavailable")).toBeTruthy();
  }
});

test("only homogeneous flat records render as a table, with values aligned by key", () => {
  const view = render(<ToolCallView call={result([{ a: true, b: 0 }, { b: null, a: "safe" }])} />);
  expect(within(output()).getAllByRole("cell").map(cell => cell.textContent)).toEqual(["true", "0", "safe", "null"]);
  for (const value of [[], [{ a: 1 }, { b: 2 }], [{ nested: [1] }], [null], { a: 2 }, false, null]) {
    view.rerender(<ToolCallView call={result(value)} />);
    expect(within(output()).queryByRole("table")).toBeNull();
    expect(output().textContent).toBeTruthy();
  }
});

test("Markdown is sanitized, unified diffs remain literal, malformed diffs fall back to JSON", async () => {
  const view = render(<ToolCallView call={result("**Ready** [x](javascript:bad) <script>bad</script>")} />);
  expect((await screen.findByText("Ready")).tagName).toBe("STRONG");
  expect(output().querySelector("script, a[href^='javascript:']")).toBeNull();
  view.rerender(<ToolCallView call={result({ kind: "diff", diff: "@@ -1 +1 @@\n-old\n+<img>" })} />);
  expect(within(output()).getByText("+<img>").getAttribute("data-line")).toBe("add");
  expect(output().querySelector("img")).toBeNull();
  view.rerender(<ToolCallView call={result({ kind: "diff", diff: 1 })} />);
  expect(output().textContent).toContain('"diff"');
});

const create = { version: "1.0", createSurface: { surfaceId: "trip" } };
const update = { version: "1.0", updateComponents: {
  surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Platform nine" }],
} };

test("inline v1.0 surfaces render in isolation and invalid message lists stay JSON", async () => {
  const view = render(<StrictMode><ToolCallView call={result([create, update])} /></StrictMode>);
  expect(await screen.findByText("Platform nine")).toBeTruthy();
  view.rerender(<ToolCallView call={result([create, { version: "1.0", callRendererFunction: {} }])} />);
  expect(output().textContent).not.toContain("Platform nine");
  expect(within(output()).getByRole("button", { name: /2 items/, expanded: true })).toBeTruthy();
});

test("MCP references render the live surface without taking ownership of it", () => {
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
  processor.process(create);
  processor.process(update);
  const call = result({ _meta: { "org.a2ui/ui": { resourceUri: "a2ui://layout", structuredContentSurfaceId: "trip" } } });
  const view = render(<ToolCallView call={call} processor={processor} />);
  expect(within(output()).getByText("Platform nine")).toBeTruthy();
  const layout = result({ _meta: { "org.a2ui/ui": { resourceUri: "a2ui://layout" } } });
  view.rerender(<ToolCallView call={layout} processor={processor}
    resolveSurfaceId={uri => uri === "a2ui://layout" ? "trip" : undefined} />);
  expect(within(output()).getByText("Platform nine")).toBeTruthy();
  view.unmount();
  expect(processor.getSurface("trip")).toBeDefined();
  processor.dispose();
});

test("MCP inline messages work alongside an explicit target without a live chat", async () => {
  const call = result({ _meta: { "org.a2ui/ui": { messages: [create, update], structuredContentSurfaceId: "trip" } } });
  render(<ToolCallView call={call} />);
  expect(await screen.findByText("Platform nine")).toBeTruthy();
});
