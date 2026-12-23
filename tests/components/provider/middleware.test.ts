import { expect, test, vi } from "vitest";
import { withMiddleware } from "../../../src/components/provider/middleware";
import type { NormalizedStreamEvent, TransportAdapter, TransportSendRequest } from "../../../src/core";

const request = { threadId: "chat", runId: "1", messages: [{ id: "a", role: "user", content: "private" }] };
const signal = new AbortController().signal;

function adapter(events: NormalizedStreamEvent[]): TransportAdapter {
  return {
    protocol: "custom",
    async *send() { yield* await Promise.resolve(events); },
  };
}

async function collect(transport: TransportAdapter, input: TransportSendRequest = request) {
  const events = [];
  for await (const event of transport.send(input)) events.push(event);
  return events;
}

test("middleware transforms requests and chunks in order, preserving the host signal", async () => {
  const host = adapter([{ type: "text-delta", partId: "p", delta: "hello" }]);
  const sent = vi.spyOn(host, "send");
  const transport = withMiddleware(host, [{
    onBeforeSend: input => Promise.resolve({ ...input, messages: [], signal: new AbortController().signal }),
    onStreamChunk: event => event.type === "text-delta" ? { ...event, delta: "safe" } : event,
  }, {
    onBeforeSend: input => ({ ...input, forwardedProps: { count: input.messages.length } }),
    onStreamChunk: event => event.type === "text-delta" ? { ...event, delta: event.delta + "!" } : event,
  }]);
  expect(await collect(transport, { ...request, signal })).toEqual([{ type: "text-delta", partId: "p", delta: "safe!" }]);
  expect(sent).toHaveBeenCalledWith({ ...request, messages: [], forwardedProps: { count: 0 }, signal });
  expect(request.messages[0]?.content).toBe("private");
  expect("sendProtocolEnvelope" in transport).toBe(false);
});

test("tool middleware runs once per invocation, including complete Classic calls", async () => {
  const onToolInvoke = vi.fn();
  const frames: NormalizedStreamEvent[] = ["start", "input-delta", "input-available", "output-available"].map(type =>
    ({ type: "tool-call", payload: { type, toolCallId: "a" } }));
  frames.push({ type: "tool-call", payload: { type: "input-available", toolCallId: "b" } });
  expect(await collect(withMiddleware(adapter(frames), [{ onToolInvoke }]))).toEqual(frames);
  expect(onToolInvoke).toHaveBeenCalledTimes(2);
  expect(onToolInvoke).toHaveBeenLastCalledWith({ type: "input-available", toolCallId: "b" });
});

test("failed preflight blocks the send and notifies all observers even when an observer throws", async () => {
  const host = adapter([]);
  const sent = vi.spyOn(host, "send");
  const error = new Error("denied");
  const onError = vi.fn();
  const transport = withMiddleware(host, [{
    onBeforeSend: () => { throw error; }, onError: () => { throw new Error("observer"); },
  }, { onError }]);
  await expect(collect(transport)).rejects.toThrow(AggregateError);
  expect(sent).not.toHaveBeenCalled();
  expect(onError).toHaveBeenCalledExactlyOnceWith(error);
});

test("stream errors are forwarded and cancelled requests never reach the adapter", async () => {
  const host = adapter([{ type: "error", payload: { code: "TIMEOUT" } }]);
  const sent = vi.spyOn(host, "send");
  const onError = vi.fn();
  const transport = withMiddleware(host, [{ onError }]);
  expect(await collect(transport)).toHaveLength(1);
  expect(onError).toHaveBeenCalledExactlyOnceWith({ code: "TIMEOUT" });
  await expect(collect(transport, { ...request, signal: AbortSignal.abort() })).rejects.toMatchObject({ name: "AbortError" });
  expect(sent).toHaveBeenCalledOnce();
  expect(onError).toHaveBeenCalledOnce();
});

test("action middleware transforms only actions and preserves metadata and adapter capabilities", async () => {
  const sendProtocolEnvelope = vi.fn<NonNullable<TransportAdapter["sendProtocolEnvelope"]>>().mockResolvedValue([]);
  const negotiateCapabilities = vi.fn<NonNullable<TransportAdapter["negotiateCapabilities"]>>().mockResolvedValue(null);
  const host = { ...adapter([]), sendProtocolEnvelope, negotiateCapabilities };
  const action = { surfaceId: "trip", sourceComponentId: "root", name: "book", context: {},
    timestamp: "2026-01-01T00:00:00.000Z", userMessage: "private" };
  const metadata = { requestId: "1" };
  const transport = withMiddleware(host, [{ onA2UIAction: value => ({ ...value, userMessage: "safe" }) }]);
  await transport.sendProtocolEnvelope?.({ version: "1.0", action }, metadata, signal);
  expect(sendProtocolEnvelope).toHaveBeenCalledWith({ version: "1.0", action: { ...action, userMessage: "safe" } }, metadata, signal);
  const call = { version: "1.0" as const, callAgentFunction: { functionCallId: "id" } };
  await transport.sendProtocolEnvelope?.(call, {}, signal);
  expect(sendProtocolEnvelope).toHaveBeenLastCalledWith(call, {}, signal);
  await transport.negotiateCapabilities?.({}, "model");
  expect(negotiateCapabilities).toHaveBeenCalledWith({}, "model");
});
