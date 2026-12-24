import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ToolCallGroup } from "../../../src";
import type { ToolCallRecord } from "../../../src/core";
import { OmniMotionProvider } from "../../../src/motion";

afterEach(cleanup);

const base = (id: string, messageId = "turn") => ({ id, messageId, toolName: id, args: {} });
const running = (id: string, startedAtMs = 0): ToolCallRecord =>
  ({ ...base(id), startedAtMs, status: "executing" });
const done = (id: string, startedAtMs = 0, durationMs = 20): ToolCallRecord =>
  ({ ...base(id), startedAtMs, durationMs, status: "output-available", output: id + " result" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

test("empty and single calls have no group chrome, and separate turns never merge", () => {
  const view = render(<ToolCallGroup calls={[]} />);
  expect(view.container.childElementCount).toBe(0);
  view.rerender(<ToolCallGroup calls={[done("first")]} />);
  expect(screen.getByText("first result")).toBeTruthy();
  view.rerender(<ToolCallGroup calls={[done("first"), { ...running("second"), messageId: "other" }]} />);
  expect(button(/first/)).toBeTruthy();
  expect(button(/second/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /tools/ })).toBeNull();
});

test("sequential calls keep individual panels without duplicating page landmarks", () => {
  render(<ToolCallGroup calls={[done("one"), done("two", 30)]} />);
  expect(screen.getAllByRole("group", { name: "Result" })).toHaveLength(2);
  expect(screen.queryByRole("region")).toBeNull();
});

test("same-turn tools start collapsed and preserve disclosures as the last result arrives", () => {
  const calls = [done("train"), done("seats"), running("fare")];
  const view = render(<ToolCallGroup calls={calls} />);
  const header = button("Running 3 tools (2 complete, 1 pending)");
  const panel = document.getElementById(header.getAttribute("aria-controls") ?? "");
  expect(header.getAttribute("aria-expanded")).toBe("false");
  expect(panel?.hasAttribute("inert")).toBe(true);
  expect(screen.queryByRole("button", { name: /train/ })).toBeNull();
  fireEvent.click(header);
  fireEvent.click(button(/fare/));
  view.rerender(<ToolCallGroup calls={[done("train"), done("seats"), done("fare", 5)]} />);
  expect(button("Finished 3 tools (3 complete)")).toBe(header);
  expect(header.getAttribute("aria-expanded")).toBe("true");
  expect(button(/fare/).getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("group", { name: "Result" }).textContent).toContain("fare result");
  fireEvent.click(header);
  fireEvent.click(header);
  expect(button(/fare/).getAttribute("aria-expanded")).toBe("true");
});

test("adjacent intervals stay separate while overlapping batches retain caller order", () => {
  const calls = [done("late", 15, 5), done("first", 0, 10), done("bridge", 8, 10),
    done("single", 20, 10), running("live", 30), running("next", 35)];
  render(<ToolCallGroup calls={calls} />);
  const group = button("Finished 3 tools (3 complete)");
  fireEvent.click(group);
  const panel = screen.getByRole("group", { name: "Finished 3 tools (3 complete)" });
  const names = within(panel).getAllByRole("button").map(node => node.textContent);
  expect(names).toEqual([expect.stringMatching(/^late/), expect.stringMatching(/^first/), expect.stringMatching(/^bridge/)]);
  expect(button(/single/)).toBeTruthy();
  expect(button("Running 2 tools (2 pending)")).toBeTruthy();
});

test("untimed calls, approval and terminal failures are counted without reporting success", () => {
  const calls: ToolCallRecord[] = [
    { ...base("hold"), status: "awaiting-approval" },
    { ...base("fail"), status: "output-error", error: { code: "offline", message: "Offline", recoverable: true } },
    { ...base("deny"), status: "denied" },
    { ...base("cancel"), status: "cancelled" },
    { id: "input", toolName: "input", messageId: "turn", status: "input-streaming", argsText: "{" },
  ];
  const view = render(<ToolCallGroup calls={calls} />);
  expect(button("Running 5 tools (1 failed, 1 denied, 1 cancelled, 2 pending)")).toBeTruthy();
  view.rerender(<ToolCallGroup calls={calls.slice(1, 4)} />);
  expect(button("Finished 3 tools (1 failed, 1 denied, 1 cancelled)")).toBeTruthy();
});

test("separate turns toggle independently and respect disabled motion", () => {
  const calls = [running("a"), { ...running("b"), messageId: "two" },
    running("c"), { ...running("d"), messageId: "two" }];
  render(<OmniMotionProvider preset="none"><ToolCallGroup calls={calls} /></OmniMotionProvider>);
  const [first, second] = screen.getAllByRole("button", { name: "Running 2 tools (2 pending)" });
  if (!first || !second) throw new Error("Expected two separate groups");
  fireEvent.click(first);
  expect(second.getAttribute("aria-expanded")).toBe("false");
  const panel = screen.getByRole("group", { name: "Running 2 tools (2 pending)" });
  expect(panel.style.transition).toBe("none");
  expect(within(panel).getByRole("button", { name: /^c\s*Running/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^d\s*Running/ })).toBeNull();
});
