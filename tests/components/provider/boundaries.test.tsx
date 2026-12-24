import { StrictMode, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  A2UICanvas, MessageErrorBoundary, OmniChatProvider, SurfaceErrorBoundary, ToolCallErrorBoundary, useOmniChat,
} from "../../../src";
import type { TelemetrySink, TransportAdapter } from "../../../src/core";

afterEach(cleanup);
const transport: TransportAdapter = { protocol: "custom", send() { throw new Error("Unexpected request"); } };
const secret = "private passenger data";
function Broken(): never {
  throw Object.assign(new TypeError(secret), { name: secret, stack: secret });
}
function scope(children: ReactNode, recordMetric: TelemetrySink["recordMetric"]) {
  const telemetry = { recordMetric, startSpan: () => ({ end: vi.fn() }) };
  return <OmniChatProvider config={{ transport, telemetry }}>{children}</OmniChatProvider>;
}
const metric = "ui.render.error_count";

test("one failed message preserves the draft, previous messages and other providers, and can retry", () => {
  const record = vi.fn();
  const other = vi.fn();
  const tree = (broken: boolean) => <StrictMode>
    {scope(<>
      <MessageErrorBoundary><span>Previous reply</span></MessageErrorBoundary>
      <MessageErrorBoundary resetKey={secret}>{broken ? <Broken /> : "Recovered message"}</MessageErrorBoundary>
      <input aria-label="Draft" />
    </>, record)}
    {scope("Other chat", other)}
  </StrictMode>;
  const view = render(tree(false), { onCaughtError: vi.fn() });
  const draft = screen.getByRole<HTMLInputElement>("textbox");
  fireEvent.change(draft, { target: { value: "Unsent" } });
  view.rerender(tree(true));
  expect(screen.getByRole("alert").textContent).toContain("Could not display this message");
  expect(screen.getByText("Previous reply")).toBeTruthy();
  expect(screen.getByText("Other chat")).toBeTruthy();
  expect(record).toHaveBeenCalledExactlyOnceWith(metric, 1, { boundary: "message", category: "TypeError", phase: "render" });
  expect(other).not.toHaveBeenCalled();
  expect(view.container.textContent).not.toContain(secret);
  view.rerender(tree(false));
  fireEvent.click(screen.getByRole("button", { name: "Retry message" }));
  expect(screen.getByText("Recovered message")).toBeTruthy();
  expect(screen.getByRole("textbox")).toBe(draft);
  expect(draft.value).toBe("Unsent");
});

test("a broken custom tool falls back inside the same message until its key changes", () => {
  const record = vi.fn();
  const tree = (id: string, broken: boolean) => scope(<MessageErrorBoundary>
    <span>Surrounding text</span>
    <ToolCallErrorBoundary resetKey={id} fallback={<strong>Default tool result</strong>}>
      {broken ? <Broken /> : "Custom tool result"}
    </ToolCallErrorBoundary>
  </MessageErrorBoundary>, record);
  const view = render(tree(secret, true), { onCaughtError: vi.fn() });
  expect(screen.getByText("Default tool result")).toBeTruthy();
  expect(screen.getByText("Surrounding text")).toBeTruthy();
  expect(record).toHaveBeenCalledExactlyOnceWith(metric, 1, { boundary: "tool", category: "TypeError", phase: "render" });
  view.rerender(tree(secret, false));
  expect(screen.getByText("Default tool result")).toBeTruthy();
  view.rerender(tree("new", false));
  expect(screen.getByText("Custom tool result")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a canvas failure stays inside its surface and reports only safe fields to the nearest sink", () => {
  const parent = vi.fn();
  const record = vi.fn();
  let client!: ReturnType<typeof useOmniChat>["processor"];
  function Canvas() {
    client = useOmniChat().processor;
    return <A2UICanvas processor={client} surfaceId="trip" title="Journey" />;
  }
  const catalogId = "urn:demo";
  render(scope(<OmniChatProvider config={{ transport, telemetry: { recordMetric: record, startSpan: () => ({ end: vi.fn() }) },
    a2uiCatalogs: [{ catalogId, schema: { components: { Ticket: {} } }, components: { Ticket: Broken } }],
  }}>
    <MessageErrorBoundary><span>Ticket details</span><Canvas /></MessageErrorBoundary>
  </OmniChatProvider>, parent), { onCaughtError: vi.fn() });
  act(() => { client.process({ version: "1.0", createSurface: { surfaceId: "trip", components: [
    { id: "root", component: "Ticket", "@catalogId": catalogId },
  ] } }); });
  expect(screen.getByText("Ticket details")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Journey");
  fireEvent.click(screen.getByRole("button", { name: "Inspect error" }));
  expect(record.mock.calls.filter(([name]) => name === metric))
    .toEqual([[metric, 1, { boundary: "surface", category: "TypeError", phase: "render" }]]);
  expect(parent).not.toHaveBeenCalled();
});

test("a rejected reload is distinct from a render failure and cannot leak arbitrary thrown values", async () => {
  const record = vi.fn();
  const view = render(scope(<SurfaceErrorBoundary title="Trip" onReload={() => Promise.reject(new Error(secret))}>
    <Broken />
  </SurfaceErrorBoundary>, record), { onCaughtError: vi.fn() });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Reload surface" }));
    await Promise.resolve();
  });
  expect(record).toHaveBeenCalledTimes(2);
  expect(record).toHaveBeenLastCalledWith(metric, 1, { boundary: "surface", category: "Render error", phase: "reload" });
  expect(view.container.textContent).not.toContain(secret);
});

test.each(["throw", "reject"])("a failing exporter cannot replace the fallback (%s)", async mode => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    const send = () => {
      if (mode === "reject") return Promise.reject(new Error(secret));
      throw new Error(secret);
    };
    // eslint-disable-next-line @typescript-eslint/no-misused-promises -- Simulate a JS exporter returning a rejected promise from a void hook.
    render(scope(<MessageErrorBoundary><Broken /></MessageErrorBoundary>, send),
      { onCaughtError: vi.fn() });
    await act(() => Promise.resolve());
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(secret);
  } finally {
    warn.mockRestore();
  }
});
