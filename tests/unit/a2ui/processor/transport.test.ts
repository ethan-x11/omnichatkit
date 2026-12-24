import { expect, test, vi } from "vitest";
import { A2UIMessageProcessor } from "../../../../src/a2ui";
import type { TransportAdapter } from "../../../../src/core/transport";

const create = (sendDataModel = false) => ({ version: "1.0", createSurface: {
  surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Train" }],
  dataModel: { city: "Kyoto" }, sendDataModel,
} });
const reply = { version: "1.0" as const, updateDataModel: { surfaceId: "trip", path: "/platform", value: "4" } };
const dispatch = (processor: A2UIMessageProcessor) => processor.dispatchAction("trip", "root", {
  event: { name: "platform", context: { city: { "@path": "/city" } }, userMessage: { "@path": "/city" } },
});
type Send = NonNullable<TransportAdapter["sendProtocolEnvelope"]>;

test.each([false, true])("action transport awaits replies and respects sendDataModel=%s", async enabled => {
  const sendProtocolEnvelope = vi.fn<Send>().mockResolvedValue([reply]);
  const onMessage = vi.fn();
  const processor = new A2UIMessageProcessor({ transport: { sendProtocolEnvelope }, onMessage });
  processor.process(create(enabled));
  const surface = processor.getSurface("trip");
  await dispatch(processor);
  const envelope = sendProtocolEnvelope.mock.calls[0]?.[0];
  if (!envelope || !("action" in envelope) || typeof envelope.action.timestamp !== "string") {
    throw new Error("Expected timestamped action");
  }
  expect(sendProtocolEnvelope).toHaveBeenCalledExactlyOnceWith({
    version: "1.0", action: {
      surfaceId: "trip", sourceComponentId: "root", name: "platform", context: { city: "Kyoto" },
      userMessage: "Kyoto", timestamp: new Date(envelope.action.timestamp).toISOString(),
    },
  }, {
    a2uiRendererCapabilities: processor.getRendererCapabilities(),
    ...(enabled && { a2uiRendererDataModel: { version: "1.0", surfaces: { trip: { city: "Kyoto" } } } }),
  }, surface?.signal);
  expect(onMessage).not.toHaveBeenCalled();
  expect(surface?.model.read("/platform")).toBe("4");
});

test("actions accept void replies, propagate failures and reject malformed batches before applying them", async () => {
  const sendProtocolEnvelope = vi.fn<Send>().mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce([reply, { version: "1.0", updateDataModel: {} }])
    .mockResolvedValueOnce([{ ...reply, updateDataModel: { ...reply.updateDataModel, surfaceId: "missing" } }]);
  const processor = new A2UIMessageProcessor({ transport: { sendProtocolEnvelope } });
  processor.process(create());
  await expect(dispatch(processor)).resolves.toBeUndefined();
  await expect(dispatch(processor)).rejects.toThrow("offline");
  await expect(dispatch(processor)).rejects.toThrow(/reply/);
  expect(processor.getSurface("trip")?.model.read("/platform")).toBeUndefined();
  await expect(dispatch(processor)).rejects.toThrow(/reply/);
});

test("a pending send is cancelled on deletion even if the adapter ignores the signal", async () => {
  const sendProtocolEnvelope = vi.fn<Send>();
  let finish!: () => void;
  const sent = new Promise<void>(resolve => {
    sendProtocolEnvelope.mockImplementation(() => new Promise(done => {
      finish = () => { done([reply]); };
      resolve();
    }));
  });
  const processor = new A2UIMessageProcessor({ transport: { sendProtocolEnvelope } });
  processor.process(create());
  const pending = dispatch(processor);
  await sent;
  processor.process({ version: "1.0", deleteSurface: { surfaceId: "trip" } });
  processor.process(create());
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(sendProtocolEnvelope.mock.calls[0]?.[2].aborted).toBe(true);
  finish();
  await Promise.resolve();
  expect(processor.getSurface("trip")?.model.read("/platform")).toBeUndefined();
});

test("a user action is audited before it is sent, without its content", async () => {
  const order: string[] = [];
  const recordAudit = vi.fn(() => { order.push("audit"); });
  const processor = new A2UIMessageProcessor({ transport: { sendProtocolEnvelope() { order.push("send"); return Promise.resolve([]); } } });
  processor.process(create());
  const navigation = { sessionId: "chat", isActive: () => true, open: vi.fn(), telemetry: { recordAudit } };
  await processor.dispatchAction("trip", "root", { event: { name: "book", context: { card: "4111 1111" } } }, undefined, navigation);
  expect(order).toEqual(["audit", "send"]);
  expect(recordAudit).toHaveBeenCalledExactlyOnceWith({ timestamp: expect.any(Number) as number, sessionId: "chat",
    actor: "user", eventType: "action", payloadHash: expect.stringMatching(/^[\da-f]{64}$/) as string });
  recordAudit.mockImplementation(() => { throw new Error("Audit log offline"); });
  await expect(processor.dispatchAction("trip", "root", { event: { name: "book" } }, undefined, navigation)).rejects.toThrow("offline");
  expect(order).toEqual(["audit", "send"]);
});

test("telemetry times valid messages and counts rejected ones", () => {
  const end = vi.fn();
  const startSpan = vi.fn(() => ({ end }));
  const recordMetric = vi.fn();
  const processor = new A2UIMessageProcessor({ telemetry: { startSpan, recordMetric } });
  const names = () => recordMetric.mock.calls.splice(0).map(([name]) => String(name));
  expect(processor.process(create())).toBe(true);
  expect(names()).toEqual(["a2ui.message.validate_ms", "a2ui.message.apply_ms"]);
  expect(processor.process({ version: "0.9" })).toBe(false);
  expect(names()).toEqual(["a2ui.message.validate_ms", "a2ui.frame.dropped_count"]);
  expect(processor.process(create())).toBe(false);
  expect(names()).toEqual(["a2ui.message.validate_ms", "a2ui.message.apply_ms", "a2ui.frame.dropped_count"]);
  expect(startSpan.mock.calls).toEqual([["a2ui.message.validate"], ["a2ui.message.apply"], ["a2ui.message.validate"],
    ["a2ui.message.validate"], ["a2ui.message.apply"]]);
  expect(end).toHaveBeenCalledTimes(5);
});
