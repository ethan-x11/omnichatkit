import { expect, test, vi } from "vitest";
import { createOmniChatStore, createTelemetry, type AuditEvent, type TelemetrySink } from "../../../../src/core";

const audit: AuditEvent = {
  timestamp: 100, sessionId: "s", actor: "user", eventType: "approve", payloadHash: "digest",
};

test("the telemetry facade forwards measurements and immutable audit metadata", () => {
  const end = vi.fn();
  const sink = {
    startSpan: vi.fn(() => ({ end })), recordMetric: vi.fn(), recordAudit: vi.fn<(event: AuditEvent) => void>(),
  };
  const telemetry = createTelemetry(sink);
  telemetry.startSpan("chat.stream", { retry: true }).end();
  telemetry.recordMetric("chat.stream.ttft_ms", 15, { model: "test" });
  telemetry.recordAudit({ ...audit, rawText: "private" } as AuditEvent);
  expect(sink.startSpan).toHaveBeenCalledWith("chat.stream", { retry: true });
  expect(end).toHaveBeenCalledOnce();
  expect(sink.recordMetric).toHaveBeenCalledWith("chat.stream.ttft_ms", 15, { model: "test" });
  const emitted = sink.recordAudit.mock.calls[0]?.[0];
  expect(emitted).toEqual(audit);
  expect(Object.isFrozen(emitted)).toBe(true);
});

test("telemetry is optional, with an independently optional audit sink", () => {
  const telemetry = createTelemetry();
  telemetry.startSpan("chat.stream").end();
  telemetry.recordMetric("tool.status.count", 1);
  telemetry.recordAudit(audit);
  const sink = { startSpan: vi.fn(), recordMetric: vi.fn() } satisfies TelemetrySink;
  createTelemetry(sink).recordAudit(audit);
  expect(sink.recordMetric).not.toHaveBeenCalled();
});

test("a failed cache read ends its span without exposing chat content or identifiers", async () => {
  const end = vi.fn();
  const telemetry = { startSpan: vi.fn(() => ({ end })), recordMetric: vi.fn() };
  const store = createOmniChatStore({
    instanceId: "private", telemetry, rehydrate: () => Promise.resolve(null),
  });
  for (let i = 0; i < 6; i++) {
    const id = `s${String(i)}`;
    store.dispatch({ type: "session/upsert", session: {
      id, title: "private", createdAtMs: 0, updatedAtMs: 0, archived: false, pinned: false,
      modelId: null, modelParameters: {}, tags: [],
    } });
    await store.selectSession(id);
    store.dispatch({ type: "message/append", message: {
      id, sessionId: id, parentId: null, role: "user", parts: [], createdAtMs: 0,
    } });
  }
  await store.selectSession("s1");
  await expect(store.selectSession("s0")).rejects.toThrow();
  expect(telemetry.startSpan.mock.calls).toEqual([["chat.session.rehydrate", undefined]]);
  expect(telemetry.recordMetric.mock.calls).toEqual([
    ["chat.session.cache_hit", 1, undefined], ["chat.session.cache_hit", 0, undefined],
  ]);
  expect(end).toHaveBeenCalledOnce();
});
