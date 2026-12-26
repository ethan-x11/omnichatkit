import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  OmniChatProvider, ToolCallContainer, ToolCallGroup, type ToolCallCustomizationConfig, type ToolRendererRegistry,
} from "../../../src";
import type { ToolCallRecord, TransportAdapter } from "../../../src/core";

afterEach(cleanup);
const base = { id: "fares", messageId: "m", toolName: "rail:city:fare" };
const call = { ...base, args: { from: "Central" }, durationMs: 45, status: "output-available", output: "Standard" } as const;
const seats = { ...call, id: "seats", toolName: "rail:seats", output: "Seat 4" };
const renderers: ToolRendererRegistry = {
  "*": () => "Any tool",
  "rail:*": () => "Rail tool",
  "rail:city:*": () => "City tool",
  "rail:city:fare": function Fare({ args, output }) {
    const [open, setOpen] = useState(false);
    return <button onClick={() => { setOpen(!open); }}>{open ? JSON.stringify(output) : JSON.stringify(args)}</button>;
  },
};
const Button = (name: RegExp) => screen.getByRole("button", { name });

test("renderers and slots receive a JSON string as sent, while the standard view shows it as a table", () => {
  const output = '[{"train":"Express"}]';
  const seen: unknown[] = [];
  const view = render(<ToolCallContainer call={{ ...call, output }} config={{ slots: {
    OutputViewer: props => { seen.push(props.output); return <section aria-label="Slot">{props.children}</section>; },
  } }} />);
  expect(within(screen.getByRole("region", { name: "Slot" })).getByRole("cell").textContent).toBe("Express");
  view.rerender(<ToolCallContainer call={{ ...call, output }} config={{ renderers: {
    "*": props => { seen.push(props.output); return "Any tool"; },
  } }} />);
  expect(view.container.textContent).toBe("Any tool");
  expect(new Set(seen)).toEqual(new Set([output]));
});

test("headless wins even with a null result, then exact, longest prefix, wildcard and standard view", () => {
  const slots = { Header: () => <span>Custom header</span> };
  const view = render(<ToolCallContainer call={call} config={{ renderers, slots, renderToolCall: () => null }} />);
  expect(view.container.textContent).toBe("");
  view.rerender(<ToolCallContainer call={call} config={{ renderers, slots, renderToolCall: props => props.title }} />);
  expect(view.container.textContent).toBe("rail:city:fare");
  view.rerender(<ToolCallContainer call={call} config={{ renderers, slots }} />);
  fireEvent.click(Button(/Central/));
  expect(Button(/Standard/)).toBeTruthy();
  for (const [toolName, text] of [["rail:city:times", "City tool"], ["rail:map", "Rail tool"],
    ["railway:city:times", "Any tool"], ["constructor", "Any tool"], ["__proto__", "Any tool"]] as const) {
    view.rerender(<ToolCallContainer call={{ ...call, toolName }} config={{ renderers, slots }} />);
    expect(view.container.textContent).toBe(text);
  }
  view.rerender(<ToolCallContainer call={call} config={{ slots }} />);
  expect(screen.getByText("Custom header")).toBeTruthy();
  view.rerender(<ToolCallContainer call={call} />);
  expect(Button(/^Fare/)).toBeTruthy();
});

test("prefix selection respects namespace boundaries, independent of insertion order", () => {
  const map = { "rail:city:*": () => "Nested", "rail:*": () => "Outer", "rail*": () => "Invalid" };
  const view = render(<ToolCallContainer call={call} config={{ renderers: map }} />);
  expect(view.container.textContent).toBe("Nested");
  view.rerender(<ToolCallContainer call={{ ...call, toolName: "railway" }} config={{ renderers: map }} />);
  expect(Button(/^Railway/)).toBeTruthy();
});

test("level one controls initial expansion, argument visibility, byte budget and duration", () => {
  const defaults = { defaultExpanded: false, showExecutionDuration: false, maxPreviewBytes: 3 };
  const partial: ToolCallRecord = { ...base, status: "input-streaming", argsText: "ab🚆c" };
  const view = render(<ToolCallContainer call={partial} config={{ defaults }} />);
  fireEvent.click(Button(/^Fare/));
  expect(view.container.querySelector("pre")?.textContent).toBe("ab");
  fireEvent.click(Button(/Expand full/));
  expect(view.container.textContent).toContain("ab🚆c");
  view.rerender(<ToolCallContainer call={call} config={{ defaults: { ...defaults, showRawArguments: false } }} />);
  expect(screen.getByText("Standard")).toBeTruthy();
  expect(view.container.textContent).not.toMatch(/Arguments|Central|45 ms/);
});

test("level three can compose the header and replace each standard section", () => {
  const slots: ToolCallCustomizationConfig["slots"] = {
    Header: ({ children, expanded, toggle }) => <><button onClick={toggle}>{expanded ? "Hide" : "Show"}</button>{children}</>,
    StatusBadge: ({ status }) => <span>State {status}</span>,
    ArgumentViewer: ({ argsText }) => <span>Input {argsText}</span>,
    OutputViewer: ({ output }) => <span>Ticket {JSON.stringify(output)}</span>,
    ApprovalBar: ({ call }) => <span>Confirm {call.toolName}</span>,
  };
  const view = render(<ToolCallContainer call={call} config={{ slots }} />);
  expect(screen.getByText("State output-available")).toBeTruthy();
  expect(screen.getByText(/Input .*Central/)).toBeTruthy();
  expect(screen.getByText(/Ticket .*Standard/)).toBeTruthy();
  expect(screen.queryByText(/Confirm/)).toBeNull();
  fireEvent.click(Button(/Hide/));
  expect(Button(/^Fare/).getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(Button(/Show/));
  view.rerender(<ToolCallContainer call={{ ...base, args: {}, status: "awaiting-approval" }} config={{ slots }} />);
  expect(screen.getByText("Confirm rail:city:fare")).toBeTruthy();
  expect(screen.queryByText(/Ticket/)).toBeNull();
});

const transport: TransportAdapter = { protocol: "custom", send() { throw new Error("Unexpected request"); } };
function Broken(): never { throw new Error("sensitive"); }

test.each<[string, ToolCallCustomizationConfig]>([
  ["headless", { renderToolCall: Broken, renderers }],
  ["exact", { renderers: { ...renderers, "rail:city:fare": Broken } }],
  ["slot", { slots: { OutputViewer: Broken } }],
])("a broken %s renderer falls back once with no argument or metric leakage", (_, config) => {
  const recordMetric = vi.fn();
  const telemetry = { recordMetric, startSpan: () => ({ end: vi.fn() }) };
  const tree = (output: string) => <OmniChatProvider config={{ transport, telemetry }}>
    <ToolCallContainer call={{ ...call, output }} config={{ ...config, defaults: { showRawArguments: false } }} />
  </OmniChatProvider>;
  const view = render(tree("Standard"), { onCaughtError: vi.fn() });
  expect(screen.getByText("Standard")).toBeTruthy();
  view.rerender(tree("Updated"));
  expect(screen.getByText("Updated")).toBeTruthy();
  expect(view.container.textContent).not.toMatch(/Central|sensitive/);
  expect(recordMetric).toHaveBeenCalledExactlyOnceWith("ui.render.error_count", 1,
    { boundary: "tool", category: "Render error", phase: "render" });
});

test("recreating an inline renderer during streaming does not retry a failed call", () => {
  const recordMetric = vi.fn();
  const telemetry = { recordMetric, startSpan: () => ({ end: vi.fn() }) };
  const tree = (id: string, argsText: string) => <OmniChatProvider config={{ transport, telemetry }}>
    <ToolCallContainer call={{ ...base, id, status: "input-streaming", argsText }}
      config={{ renderToolCall: () => { throw new Error("Renderer failed"); } }} />
  </OmniChatProvider>;
  const view = render(tree("one", "{"), { onCaughtError: vi.fn() });
  view.rerender(tree("one", '{"total":'));
  expect(screen.getByText('{"total":')).toBeTruthy();
  expect(recordMetric).toHaveBeenCalledTimes(1);
  view.rerender(tree("two", "{"));
  expect(recordMetric).toHaveBeenCalledTimes(2);
});

test("groups resolve each call independently, including singletons and group slot failures", () => {
  const config: ToolCallCustomizationConfig = {
    renderers: { ...renderers, "rail:city:fare": Broken },
    slots: { GroupContainer: ({ calls, children }) => <><span>{calls.length} searches</span>{children}</> },
  };
  const calls = [call, seats];
  const view = render(<ToolCallGroup calls={calls} config={config} />, { onCaughtError: vi.fn() });
  expect(screen.getByText("2 searches")).toBeTruthy();
  expect(screen.getByText("Rail tool")).toBeTruthy();
  fireEvent.click(Button(/^Fare/));
  expect(screen.getByRole("group", { name: "Result" }).textContent).toContain("Standard");
  view.rerender(<ToolCallGroup calls={calls} config={{ ...config, slots: { GroupContainer: Broken } }} />);
  fireEvent.click(Button(/^Activity/));
  expect(Button(/^Seats/)).toBeTruthy();
  view.rerender(<ToolCallGroup calls={[seats]} config={config} />);
  expect(view.container.textContent).toBe("Rail tool");
});

test("an approval slot opens a step in the list, and the step closes again after the decision", () => {
  const slots = { ApprovalBar: () => <button>Allow</button> };
  const step = (status: "awaiting-approval" | "denied") => [{ ...base, args: {}, status } as ToolCallRecord];
  const view = render(<ToolCallGroup active calls={step("awaiting-approval")} config={{ slots }} />);
  expect(Button(/^Allow/)).toBeTruthy();
  view.rerender(<ToolCallGroup active calls={step("denied")} config={{ slots }} />);
  expect(Button(/^Fare/).getAttribute("aria-expanded")).toBe("false");
});
