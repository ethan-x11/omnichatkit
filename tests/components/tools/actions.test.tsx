import { webcrypto } from "node:crypto";
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  HITLInterruptBar, OmniChatProvider, useAGUIAction, useHITL, useInterrupts, useOmniChat, useToolAction, useToolCalls,
  type OmniChatRuntime, type ToolActionDefinition, type ToolCallCustomizationConfig,
} from "../../../src";
import type { AuditEvent, JsonValue, TransportAdapter, TransportSendRequest } from "../../../src/core";

beforeEach(() => { vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const schema = {
  type: "object", additionalProperties: false, required: ["seats"],
  properties: { seats: { type: "integer", minimum: 1, maximum: 4 } },
};
const request = { threadId: "chat", runId: "run", messages: [] };
const valid = { seats: 2 };

function setup(definition: ToolActionDefinition, input: JsonValue = valid, streamed = false, turn: TransportSendRequest = request,
  toolCallConfig?: ToolCallCustomizationConfig) {
  const sent: TransportSendRequest[] = [];
  const audit: AuditEvent[] = [];
  const transport: TransportAdapter = {
    protocol: "custom",
    async *send(item) {
      sent.push(item);
      if (sent.length === 1) {
        const call = { toolName: "reserve", toolCallId: "t" };
        if (streamed) {
          yield { type: "tool-call", payload: { ...call, type: "start" } };
          for (const delta of ['{"sea', 'ts":2}']) {
            yield { type: "tool-call", payload: { type: "input-delta", toolCallId: "t", delta } };
          }
          yield { type: "tool-call", payload: { type: "input-end", toolCallId: "t" } };
        } else yield { type: "tool-call", payload: { ...call, type: "input-available", input } };
      } else yield { type: "text-delta", partId: "after", delta: "Received" };
      yield await Promise.resolve({ type: "run-finished" as const });
    },
  };
  let runtime!: OmniChatRuntime;
  let actions!: ReturnType<typeof useHITL>;
  function Register({ action }: { action: ToolActionDefinition }) {
    useToolAction(action);
    return null;
  }
  function Probe() {
    runtime = useOmniChat();
    actions = useInterrupts();
    const calls = useToolCalls();
    return <><span>{calls[0]?.status}</span><HITLInterruptBar toolCallConfig={toolCallConfig} /></>;
  }
  const telemetry = { recordMetric: vi.fn(), startSpan: () => ({ end: vi.fn() }),
    recordAudit: (event: AuditEvent) => { audit.push(event); } };
  const tree = (enabled: boolean, action = definition) => <StrictMode><OmniChatProvider config={{ transport, telemetry }}>
    {enabled && <Register action={action} />}<Probe />
  </OmniChatProvider></StrictMode>;
  const view = render(tree(true), { onCaughtError: vi.fn() });
  const { store } = runtime;
  act(() => {
    store.dispatch({ type: "session/upsert", session: { id: "chat", title: "Demo", modelId: null, tags: [],
      pinned: false, archived: false, createdAtMs: 1, updatedAtMs: 1, modelParameters: {} } });
    store.dispatch({ type: "session/select", sessionId: "chat" });
    store.dispatch({ type: "message/append", message: { id: "reply", sessionId: "chat", role: "assistant",
      parts: [], parentId: null, createdAtMs: 1 } });
  });
  let handle!: ReturnType<OmniChatRuntime["startStream"]>;
  act(() => { handle = runtime.startStream("reply", turn); });
  return { sent, audit, view, store, handle, processor: runtime.processor, unregister: () => { view.rerender(tree(false)); },
    update: (action: ToolActionDefinition) => { view.rerender(tree(true, action)); },
    actions: () => actions, call: () => store.getState().toolCallsById.t };
}

test("a client tool can return a whole A2UI batch without changing its reply to the agent", async () => {
  const output: JsonValue = [
    { version: "1.0", createSurface: { surfaceId: "booking" } },
    { version: "1.0", updateDataModel: { surfaceId: "booking", path: "/seats", value: 2 } },
  ];
  const run = setup({ name: "reserve", parameters: schema, execute: () => output },
    valid, false, { ...request, a2ui: { toolName: "reserve" } });
  await act(async () => { expect(await run.handle.done).toBe("complete"); });
  expect(run.processor.getSurface("booking")?.model.read("/seats")).toBe(2);
  expect(run.sent[1]?.messages.at(-1)?.content).toBe(JSON.stringify(output));
});

test("streamed arguments execute once and the tool response continues the assistant turn", async () => {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- Check the compatibility alias.
  expect(useAGUIAction).toBe(useToolAction);
  const execute = vi.fn<ToolActionDefinition["execute"]>(() => ({ ok: true }));
  const run = setup({ name: "reserve", parameters: schema, execute }, valid, true);
  await act(async () => { expect(await run.handle.done).toBe("complete"); });
  expect(execute).toHaveBeenCalledOnce();
  expect(execute.mock.calls[0]?.[0]).toEqual(valid);
  expect(execute.mock.calls[0]?.[1].sessionId).toBe("chat");
  expect(execute.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal);
  expect(run.call()).toMatchObject({ status: "output-available", output: { ok: true } });
  expect(run.sent).toHaveLength(2);
  expect(run.sent[0]?.tools).toContainEqual(expect.objectContaining({ name: "reserve", parameters: schema }));
  expect(run.sent[1]?.messages.at(-1)).toMatchObject({ role: "tool", toolCallId: "t", content: '{"ok":true}' });
  expect(run.store.getState().messagesById.reply?.parts.at(-1)).toMatchObject({ text: "Received" });
  expect(run.audit.map(event => event.eventType)).toEqual(["tool-execution"]);
});

test("approval edits validate before committing and a competing decision cannot execute twice", async () => {
  const execute = vi.fn(() => "Booked");
  const run = setup({ name: "reserve", parameters: schema, requiresApproval: true, execute });
  await screen.findByText("awaiting-approval");
  expect(execute).not.toHaveBeenCalled();
  expect(run.sent).toHaveLength(1);
  const actions = run.actions();
  await act(async () => {
    await expect(actions.approveWithEditedArgs("t", { seats: 9 })).rejects.toThrow(/invalid/i);
    await expect(actions.approveWithEditedArgs("t", { ...valid, extra: true })).rejects.toThrow(/invalid/i);
  });
  expect(run.call()).toMatchObject({ status: "awaiting-approval", args: valid });
  expect(run.audit).toHaveLength(0);
  await act(async () => {
    const approval = actions.approveWithEditedArgs("t", { seats: 3 });
    await expect(actions.reject("t", "Late")).rejects.toThrow();
    await approval;
    await run.handle.done;
  });
  expect(run.call()).toMatchObject({ status: "output-available", args: { seats: 3 } });
  expect(execute).toHaveBeenCalledExactlyOnceWith({ seats: 3 }, expect.anything());
  expect(run.actions().pendingInterrupts).toHaveLength(0);
  expect(run.audit.map(event => event.eventType)).toEqual(["edit-args", "approve", "tool-execution"]);
  for (const event of run.audit) {
    expect(Object.isFrozen(event)).toBe(true);
    expect(event.sessionId).toBe("chat");
    expect(event.payloadHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(event)).not.toContain("seats");
  }
});

test("a request shows the exact tool and every argument, and tells text from numbers", async () => {
  const input = { seats: 2, code: "2", note: "Near the door,\nplease", blank: " ", empty: "", when: "2026-12-24", none: null, stops: [{ city: "Harbour" }] };
  setup({ name: "reserve", parameters: { type: "object" }, requiresApproval: true, execute: () => null }, input);
  const review = await screen.findByRole("group", { name: "Approve “Reserve”?" });
  expect(within(review).getByText("reserve").tagName).toBe("CODE");
  const list = within(review).getByRole("group", { name: "Arguments" });
  expect(within(list).getAllByRole("term").map(term => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
    ["seats", "2"], ["code", '"2"'], ["note", "Near the door,\nplease"], ["blank", '" "'], ["empty", '""'], ["when", "2026-12-24"],
    ["none", "null"], ["stops", JSON.stringify(input.stops, null, 2)],
  ]);
});

test("an app's title never hides which tool asks, and a title that fails cannot hide the request", async () => {
  const tools = { reserve: { title: ({ args }: { args: Record<string, JsonValue> }) => `Book ${JSON.stringify(args.seats)} seats`, icon: <i>seat</i> } };
  setup({ name: "reserve", parameters: schema, requiresApproval: true, execute: () => null }, valid, false, request, { tools });
  const review = await screen.findByRole("group", { name: "Approve “Book 2 seats”?" });
  expect(within(review).getByText("reserve")).toBeTruthy();
  expect(within(review).getByText("seat")).toBeTruthy();
  cleanup();
  setup({ name: "reserve", parameters: schema, requiresApproval: true, execute: () => null }, valid, false, request,
    { tools: { "*": { title: () => { throw new Error("private"); } } } });
  expect(await screen.findByRole("group", { name: "Approve “Reserve”?" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
});

test("a failed decision keeps focus on its button so it can be corrected and retried once", async () => {
  const execute = vi.fn(() => null);
  setup({ name: "reserve", parameters: schema, requiresApproval: true, execute });
  fireEvent.click(await screen.findByRole("button", { name: "Edit arguments" }));
  const args = screen.getByRole("textbox", { name: "Tool arguments" });
  fireEvent.change(args, { target: { value: '{"seats":9}' } });
  const approve = screen.getByRole<HTMLButtonElement>("button", { name: "Approve edits" });
  approve.focus();
  fireEvent.click(approve);
  expect(approve.getAttribute("aria-disabled")).toBe("true");
  expect(approve.disabled).toBe(false);
  await screen.findByText("Invalid arguments. Check the JSON and allowed values.");
  expect(document.activeElement).toBe(approve);
  fireEvent.change(args, { target: { value: '{"seats":3}' } });
  fireEvent.click(approve);
  fireEvent.click(approve);
  await waitFor(() => { expect(execute).toHaveBeenCalledOnce(); });
});

test("rejection retains the reason, reports only its digest and never executes", async () => {
  const execute = vi.fn(() => null);
  const run = setup({ name: "reserve", parameters: schema, requiresApproval: true, execute });
  await screen.findByText("awaiting-approval");
  await act(async () => { await run.actions().reject("t", "Private reason"); await run.handle.done; });
  expect(run.call()).toMatchObject({ status: "denied", reason: "Private reason" });
  expect(run.audit.map(event => event.eventType)).toEqual(["reject"]);
  expect(JSON.stringify(run.audit)).not.toContain("Private reason");
  expect(execute).not.toHaveBeenCalled();
});

test("an async Standard Schema validates and transforms once before approval", async () => {
  const execute = vi.fn(() => null);
  const validate = vi.fn(async (input: unknown) => Promise.resolve(input && typeof input === "object" && "seats" in input
    ? { value: { seats: Number(input.seats) + 1 } } : { issues: [{ message: "Missing" }] }));
  const run = setup({ name: "reserve", parameters: { "~standard": { version: 1, vendor: "fixture", validate } },
    requiresApproval: true, execute });
  await screen.findByText("awaiting-approval");
  expect(run.call()?.args).toEqual({ seats: 3 });
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  await act(async () => { await run.handle.done; });
  expect(execute).toHaveBeenCalledExactlyOnceWith({ seats: 3 }, expect.anything());
  expect(validate).toHaveBeenCalledTimes(1);
});

test("invalid input and failed tools surface safe errors", async () => {
  const execute = vi.fn((): never => { throw new Error("private details"); });
  for (const input of [{ seats: 0 }, valid]) {
    const run = setup({ name: "reserve", parameters: schema, execute }, input);
    await act(async () => { await run.handle.done; });
    expect(run.call()?.status).toBe("output-error");
    expect(JSON.stringify(run.sent)).not.toContain("private details");
    run.view.unmount();
  }
  expect(execute).toHaveBeenCalledTimes(1);
});

test("stopping cancels pending approval and stale decisions cannot run", async () => {
  const execute = vi.fn(() => null);
  const run = setup({ name: "reserve", parameters: schema, requiresApproval: true, execute });
  await screen.findByText("awaiting-approval");
  act(() => { run.handle.stop(); });
  expect(await run.handle.done).toBe("stopped");
  expect(run.call()?.status).toBe("cancelled");
  await expect(run.actions().approve("t")).rejects.toThrow();
  expect(run.actions().pendingInterrupts).toHaveLength(0);
  expect(execute).not.toHaveBeenCalled();
});

test("enabling approval during validation cancels the previously automatic call", async () => {
  const execute = vi.fn(() => null);
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const validate = vi.fn(async () => { await pending; return { value: valid }; });
  const definition: ToolActionDefinition = { name: "reserve", execute,
    parameters: { "~standard": { version: 1, vendor: "fixture", validate } } };
  const run = setup(definition);
  await waitFor(() => { expect(validate).toHaveBeenCalledOnce(); });
  run.update({ ...definition, requiresApproval: true });
  await act(async () => { finish(); await run.handle.done; });
  expect(execute).not.toHaveBeenCalled();
  expect(run.call()?.status).toBe("cancelled");
});

test("unregistering the action cancels its pending decision without removing the provider", async () => {
  const execute = vi.fn(() => null);
  const run = setup({ name: "reserve", parameters: schema, requiresApproval: true, execute });
  await screen.findByText("awaiting-approval");
  run.unregister();
  expect(run.call()?.status).toBe("cancelled");
  await expect(run.actions().approve("t")).rejects.toThrow();
  await act(async () => { await run.handle.done; });
  expect(execute).not.toHaveBeenCalled();
});

test("unsupported and unsafe JSON Schema constraints never authorize execution", async () => {
  const execute = vi.fn(() => null);
  for (const parameters of [{ $ref: "https://example.invalid/schema" },
    { properties: { code: { pattern: "(a+)+$" } } }, { required: ["seats"] }]) {
    const run = setup({ name: "reserve", parameters, execute }, { code: "a" });
    await act(async () => { await run.handle.done; });
    expect(run.call()?.status).toBe("output-error");
    run.view.unmount();
  }
  expect(execute).not.toHaveBeenCalled();
});

test("unmount aborts an executing action and ignores its late output", async () => {
  let resolve!: (value: string) => void;
  const pending = new Promise<string>(finish => { resolve = finish; });
  const execute = vi.fn<ToolActionDefinition["execute"]>(() => pending);
  const run = setup({ name: "reserve", parameters: schema, execute });
  await waitFor(() => { expect(execute).toHaveBeenCalledOnce(); });
  run.view.unmount();
  expect(execute.mock.calls[0]?.[1].signal.aborted).toBe(true);
  resolve("Late");
  expect(await run.handle.done).toBe("stopped");
  expect(run.call()?.status).toBe("cancelled");
  expect(run.sent).toHaveLength(1);
});
