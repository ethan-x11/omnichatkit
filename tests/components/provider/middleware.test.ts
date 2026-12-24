import { expect, test, vi } from "vitest";
import { withMiddleware, withPersistence, type OmniChatMiddleware } from "../../../src/components/provider/middleware";
import { createMemorySessionAdapter, type NormalizedStreamEvent, type TransportAdapter, type TransportSendRequest } from "../../../src/core";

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

test("persistence hooks mask every write in order and leave reads alone", async () => {
  const storage = createMemorySessionAdapter();
  const mask = (text: string) => text.replace(/\d{4}/g, "****");
  const masks: OmniChatMiddleware = { onBeforePersist: input => "messages" in input
    ? { messages: input.messages.map(message => ({ ...message, parts: message.parts.map(part =>
      part.type === "text" ? { ...part, text: mask(part.text) } : part) })) }
    : Promise.resolve({ session: { ...input.session, ...(input.session.title && { title: mask(input.session.title) }) } }) };
  let hooks: OmniChatMiddleware[] = [masks];
  const wrapped = withPersistence(storage, () => hooks);
  const session = { title: "Card 4111", createdAtMs: 1, updatedAtMs: 1, modelId: null, modelParameters: {}, tags: [], pinned: false, archived: false };
  const { id } = await wrapped.create(session, "key");
  await wrapped.appendMessages(id, [{ id: "a", sessionId: id, role: "user", parentId: null, createdAtMs: 1,
    parts: [{ id: "t", type: "text", text: "Pay with 4111", isStreaming: false }] }]);
  expect(await wrapped.get(id)).toMatchObject({ session: { title: "Card ****" }, messages: [{ parts: [{ text: "Pay with ****" }] }] });
  hooks = [masks, { onBeforePersist: input => { if ("session" in input) expect(input.session.title).toBe("Now ****"); } }];
  await wrapped.update(id, { title: "Now 5500" });
  expect((await wrapped.list({ limit: 5 })).sessions[0]?.title).toBe("Now ****");
  await wrapped.delete(id);
  expect(await wrapped.get(id)).toBeNull();
  expect(wrapped.mode).toBe("memory");
});

test("a failed or malformed persistence hook blocks the write instead of saving the original", async () => {
  const storage = createMemorySessionAdapter();
  const update = vi.spyOn(storage, "update");
  const append = vi.spyOn(storage, "appendMessages");
  const onError = vi.fn();
  const failing = withPersistence(storage, () => [{ onBeforePersist: () => { throw new Error("No key"); }, onError }]);
  await expect(failing.appendMessages("a", [])).rejects.toThrow("No key");
  const malformed = withPersistence(storage, () => [{ onBeforePersist: () => ({ messages: [] }), onError }]);
  await expect(malformed.update("a", { title: "Private" })).rejects.toThrow("Invalid middleware write");
  expect(onError).toHaveBeenCalledTimes(2);
  expect(update).not.toHaveBeenCalled();
  expect(append).not.toHaveBeenCalled();
});
