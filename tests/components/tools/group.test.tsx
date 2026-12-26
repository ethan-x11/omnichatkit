import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ToolCallGroup, type ToolCallCustomizationConfig } from "../../../src";
import type { ToolCallRecord } from "../../../src/core";
import { OmniMotionProvider } from "../../../src/motion";

afterEach(cleanup);

const base = (id: string, messageId = "turn") => ({ id, messageId, toolName: id, args: {} });
const running = (id: string, startedAtMs = 0): ToolCallRecord =>
  ({ ...base(id), startedAtMs, status: "executing" });
const done = (id: string, startedAtMs = 0, durationMs = 20): ToolCallRecord =>
  ({ ...base(id), startedAtMs, durationMs, status: "output-available", output: id + " result" });
const failed = (id: string): ToolCallRecord =>
  ({ ...base(id), status: "output-error", error: { code: "offline", message: "Offline", recoverable: true } });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const header = () => button(/^Activity/);
const expanded = (node: HTMLElement) => node.getAttribute("aria-expanded");
const steps = () => within(screen.getByRole("group", { name: /^Activity/ })).getAllByRole("button").map(node => node.textContent);

test("a single call is one closed line, and separate turns never merge", () => {
  const view = render(<ToolCallGroup calls={[]} />);
  expect(view.container.childElementCount).toBe(0);
  view.rerender(<ToolCallGroup calls={[done("first")]} />);
  expect(expanded(button(/^First/))).toBe("false");
  view.rerender(<ToolCallGroup calls={[done("first"), { ...running("second"), messageId: "other" }]} />);
  expect(button(/^First/)).toBeTruthy();
  expect(button(/^Second/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Activity/ })).toBeNull();
});

test("calls join one list in the order given, whether or not they ran at the same time", () => {
  render(<ToolCallGroup active calls={[done("late", 15, 5), done("first", 0, 10), done("bridge", 8, 10), done("alone", 40, 10)]} />);
  expect(header().textContent).toBe("Activity · 30 ms 4 tool calls");
  expect(steps()).toEqual([/^Late/, /^First/, /^Bridge/, /^Alone/].map(name => expect.stringMatching(name) as string));
  // A repeated argument or result must not become a page landmark.
  fireEvent.click(button(/^Late/));
  expect(screen.getByRole("group", { name: "Result" }).textContent).toContain("late result");
  expect(screen.queryByRole("region")).toBeNull();
});

test("a second call puts the header above the first without closing it", () => {
  const view = render(<ToolCallGroup active calls={[running("train")]} />);
  const train = button(/^Train/);
  fireEvent.click(train);
  view.rerender(<ToolCallGroup active calls={[done("train"), running("seats")]} />);
  expect(header().textContent).toContain("2 tool calls · 1 running");
  expect(button(/^Train/)).toBe(train);
  expect(expanded(train)).toBe("true");
});

test("the list is open while the reply is written and folds when it ends", () => {
  const calls = [done("train"), done("seats", 30)];
  const view = render(<ToolCallGroup active calls={calls} />);
  expect(expanded(header())).toBe("true");
  view.rerender(<ToolCallGroup active={false} calls={calls} />);
  expect(expanded(header())).toBe("false");
  const panel = document.getElementById(header().getAttribute("aria-controls") ?? "");
  expect(panel?.hasAttribute("inert")).toBe(true);
  expect(screen.queryByRole("button", { name: /^Train/ })).toBeNull();
  fireEvent.click(header());
  expect(button(/^Train/)).toBeTruthy();
});

test("a reopened chat starts folded, and a list on its own follows its calls", () => {
  const calls = [done("train"), running("seats")];
  const view = render(<ToolCallGroup calls={calls} />);
  expect(expanded(header())).toBe("true");
  view.rerender(<ToolCallGroup calls={[done("train"), done("seats")]} />);
  expect(expanded(header())).toBe("false");
  view.unmount();
  render(<ToolCallGroup active={false} calls={[done("train"), done("seats")]} />);
  expect(expanded(header())).toBe("false");
});

test("a list that someone uses stays as they left it", () => {
  const calls = [done("train"), done("seats")];
  for (const use of [() => fireEvent.click(button(/^Train/)), () => { fireEvent.focus(button(/^Seats/)); }]) {
    const view = render(<ToolCallGroup active calls={calls} />);
    use();
    view.rerender(<ToolCallGroup active={false} calls={calls} />);
    expect(expanded(header())).toBe("true");
    view.unmount();
  }
  const view = render(<ToolCallGroup active calls={calls} />);
  fireEvent.click(header());
  view.rerender(<ToolCallGroup active calls={[...calls, running("fare")]} />);
  expect(expanded(header())).toBe("false");
});

test("the list stays open for someone who has scrolled up, because folding would move their text", () => {
  const calls = [done("train"), done("seats")];
  const tree = (active: boolean, jump: boolean) => <div data-slot="oc-auto-scroll">
    <ToolCallGroup active={active} calls={calls} />{jump && <button data-slot="oc-jump">Jump to latest</button>}
  </div>;
  const view = render(tree(true, true));
  view.rerender(tree(false, true));
  expect(expanded(header())).toBe("true");
  view.unmount();
  const end = render(tree(true, false));
  end.rerender(tree(false, false));
  expect(expanded(header())).toBe("false");
});

const surface = [{ version: "1.0", createSurface: { surfaceId: "trip" } }, { version: "1.0", updateComponents: {
  surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Platform nine" }] } }];

test("failures, approvals and interfaces stay in view after the reply", async () => {
  const shown = { ...base("ticket"), status: "output-available", output: surface } as ToolCallRecord;
  for (const call of [failed("fare"), { ...base("fare"), status: "awaiting-approval" } as ToolCallRecord, shown]) {
    const view = render(<ToolCallGroup active={false} calls={[done("train"), call]} />);
    expect(expanded(header()), call.status).toBe("true");
    view.unmount();
  }
  render(<ToolCallGroup active={false} calls={[done("train"), shown, failed("fare")]} />);
  // Nobody has to open a step to read an error or use an interface.
  expect(await screen.findByText("Platform nine")).toBeTruthy();
  expect(expanded(button(/^Ticket/))).toBe("true");
  expect(screen.getByText("Offline").closest("[hidden], [inert]")).toBeNull();
  // Reopening a chat must not read out its old errors.
  expect(screen.queryByRole("alert")).toBeNull();
  expect(expanded(button(/^Fare/))).toBe("false");
});

test("the header counts what did not simply succeed, and its time leaves out what overlaps", () => {
  const calls: ToolCallRecord[] = [
    { ...base("hold"), status: "awaiting-approval" }, failed("fail"),
    { ...base("deny"), status: "denied" }, { ...base("cancel"), status: "cancelled" },
    { id: "input", toolName: "input", messageId: "turn", status: "input-streaming", argsText: "{" },
  ];
  const view = render(<ToolCallGroup calls={calls} />);
  expect(header().textContent).toBe("Activity 5 tool calls · 1 failed · 1 denied · 1 cancelled · 1 awaiting approval · 1 running");
  view.rerender(<ToolCallGroup calls={calls.slice(1, 4)} />);
  expect(header().textContent).toBe("Activity 3 tool calls · 1 failed · 1 denied · 1 cancelled");
  const untimed = { ...base("old"), status: "output-available", output: 1, durationMs: 5 } as ToolCallRecord;
  view.rerender(<ToolCallGroup calls={[done("outer", 0, 100), done("inner", 20, 30), done("tail", 90, 60), untimed]} />);
  expect(header().textContent).toBe("Activity · 155 ms 4 tool calls");
  view.rerender(<ToolCallGroup calls={[done("a"), done("b")]} config={{ defaults: { showExecutionDuration: false } }} />);
  expect(header().textContent).toBe("Activity 2 tool calls");
});

test("an app can keep the list open or folded", () => {
  const tree = (activity: "open" | "closed", active: boolean) =>
    <ToolCallGroup active={active} calls={[done("a"), failed("b")]} config={{ defaults: { activity } }} />;
  const view = render(tree("open", true));
  view.rerender(tree("open", false));
  expect(expanded(header())).toBe("true");
  view.unmount();
  render(tree("closed", true));
  expect(expanded(header())).toBe("false");
  expect(header().textContent).toContain("1 failed");
  fireEvent.click(header());
  expect(expanded(header())).toBe("true");
});

test("results that an app opens by default stay in view", () => {
  render(<ToolCallGroup active={false} calls={[done("a"), done("b")]} config={{ defaults: { defaultExpanded: true } }} />);
  expect(expanded(header())).toBe("true");
  expect(expanded(button(/^B/))).toBe("true");
});

test("tools with their own renderer stand between lists and never fold", () => {
  const config: ToolCallCustomizationConfig = { renderers: { map: ({ title }) => <p>Drawn {title}</p> } };
  const view = render(<ToolCallGroup active={false} config={config}
    calls={[done("a"), done("b"), done("map"), done("c"), done("d"), done("e")]} />);
  expect(screen.getAllByRole("button", { name: /^Activity/ }).map(node => node.textContent))
    .toEqual(["Activity · 20 ms 2 tool calls", "Activity · 20 ms 3 tool calls"]);
  expect(screen.getByText("Drawn map").closest("[inert]")).toBeNull();
  expect(view.container.textContent).toMatch(/2 tool calls.*Drawn map.*3 tool calls/);
});

test("titles and icons come from the most specific key that sets them", () => {
  const seen = vi.fn();
  const config: ToolCallCustomizationConfig = { tools: {
    "*": { icon: <i>other</i> }, "rail:*": { icon: <i>rail</i>, title: "Rail tool" },
    "rail:fares": { title: ({ args, title, status }) => { seen(title, status); return `Fares to ${args.city as string}`; } },
  } };
  const fares: ToolCallRecord = { ...base("rail:fares"), args: { city: "Harbour" }, status: "output-available", output: "Two" };
  const view = render(<ToolCallGroup active config={config} calls={[{ id: "rail:fares", messageId: "turn",
    toolName: "rail:fares", status: "input-streaming", argsText: '{"city":' }, done("rail:map"), done("get_doc")]} />);
  // Without complete arguments a title function would show "undefined".
  expect(steps()).toEqual([/^railFares rail /, /^railRail tool/, /^otherGet doc/].map(name => expect.stringMatching(name) as string));
  expect(seen).not.toHaveBeenCalled();
  view.rerender(<ToolCallGroup active config={config} calls={[fares, done("rail:map")]} />);
  expect(button(/^Fares to Harbour/).querySelector("small")).toBeNull();
  expect(seen).toHaveBeenLastCalledWith("Fares", "output-available");
  fireEvent.click(button(/^Fares to Harbour/));
  expect(within(screen.getByRole("group", { name: "Fares to Harbour" })).getByText("rail:fares")).toBeTruthy();
});

test("a title that fails keeps the readable name, also for a custom renderer", () => {
  const broken = { title: () => { throw new Error("private"); } };
  const onCaughtError = vi.fn();
  render(<ToolCallGroup active calls={[done("get_doc"), done("map")]} config={{
    tools: { "*": broken }, renderers: { map: ({ title }) => <p>Drawn {title}</p> } }} />, { onCaughtError });
  expect(button(/^Get doc/)).toBeTruthy();
  expect(button(/^Map/)).toBeTruthy();
  expect(onCaughtError).toHaveBeenCalledTimes(2);
  cleanup();
  const renderers: ToolCallCustomizationConfig["renderers"] = { "*": ({ title }) => <p>Drawn {title}</p> };
  const view = render(<ToolCallGroup calls={[done("get_doc")]} config={{ renderers }} />);
  expect(screen.getByText("Drawn get_doc")).toBeTruthy();
  view.rerender(<ToolCallGroup calls={[done("get_doc")]} config={{ renderers, tools: { get_doc: { title: "Document" } } }} />);
  expect(screen.getByText("Drawn Document")).toBeTruthy();
});

test("separate turns toggle independently and respect disabled motion", () => {
  const calls = [running("a"), { ...running("b"), messageId: "two" },
    running("c"), { ...running("d"), messageId: "two" }];
  render(<OmniMotionProvider preset="none"><ToolCallGroup calls={calls} /></OmniMotionProvider>);
  const [first, second] = screen.getAllByRole("button", { name: "Activity 2 tool calls · 2 running" });
  if (!first || !second) throw new Error("Expected two separate groups");
  const [panel] = screen.getAllByRole("group", { name: "Activity 2 tool calls · 2 running" });
  expect(panel?.style.transition).toBe("none");
  fireEvent.click(second);
  expect(expanded(first)).toBe("true");
  expect(screen.getByRole("button", { name: /^C\s*Running/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^D\s*Running/ })).toBeNull();
});
