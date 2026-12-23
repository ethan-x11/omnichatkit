import { useState } from "react";
import { HITLInterruptBar, OmniChatProvider, useChatStore, useOmniChat, useToolAction, useToolCalls } from "omnichatkit";
import type { AuditEvent, TelemetrySink, TransportAdapter } from "omnichatkit/core";
import { Button } from "omnichatkit/ui";
import styles from "./tools.module.css";

const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ messages, runId }) {
    if (!messages.length) yield { type: "tool-call", payload: {
      type: "input-available", toolName: "reserveSeats", toolCallId: runId, input: { seats: 2 },
    } };
    yield { type: "run-finished" };
  },
};

function Reservation() {
  const { store, startStream } = useOmniChat();
  const [count, setCount] = useState(0);
  const calls = useToolCalls();
  const call = calls.at(-1);
  const stream = useChatStore(state => state.stream);
  useToolAction({
    name: "reserveSeats", description: "Reserve one to four seats", requiresApproval: true,
    parameters: { type: "object", required: ["seats"], additionalProperties: false,
      properties: { seats: { type: "integer", minimum: 1, maximum: 4 } } },
    execute({ seats }) {
      setCount(current => current + 1);
      return "Reserved " + String(seats) + (seats === 1 ? " seat" : " seats");
    },
  });
  function request() {
    const sessionId = "local";
    const id = "request-" + String(calls.length + 1);
    if (!store.getState().activeSessionId) {
      store.dispatch({ type: "session/upsert", session: { id: sessionId, title: "Coastal Express", modelId: null,
        tags: [], pinned: false, archived: false, createdAtMs: 1, updatedAtMs: 1, modelParameters: {} } });
      store.dispatch({ type: "session/select", sessionId });
    }
    store.dispatch({ type: "message/append", message: { id, sessionId, role: "assistant", parts: [],
      createdAtMs: Date.now(), parentId: calls.at(-1)?.messageId ?? null } });
    startStream(id, { threadId: sessionId, runId: id, messages: [] });
  }
  return (
    <div className={styles.review}>
      <div>
        <Button onClick={request} disabled={!!stream.activeMessageId}>Request seats</Button>
        <span>{count} {count === 1 ? "execution" : "executions"}</span>
      </div>
      <HITLInterruptBar />
      <div role="status">
        {stream.lastError?.message}
        {call?.status === "denied" && ("Rejected" + (call.reason ? " · " + call.reason : ""))}
        {call?.status === "output-available" && String(call.output)}
        {call?.status === "output-error" && call.error.message}
      </div>
    </div>
  );
}

export function ApprovalLab() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [telemetry] = useState<TelemetrySink>(() => ({
    recordMetric() { /* Only audit records are shown. */ },
    startSpan: () => ({ end() { /* No tracing in this local demo. */ } }),
    recordAudit: event => { setEvents(items => [...items, event]); },
  }));
  return (
    <div role="region" aria-label="Reservation review" className={styles.priority}>
      <h2>Reservation review</h2>
      <p>Request one to four seats on the Coastal Express. This local demo makes no real bookings.</p>
      <OmniChatProvider config={{ transport, telemetry }}><Reservation /></OmniChatProvider>
      <div className={styles.audit}>
        <h3>Audit trail</h3>
        {events.length === 0 && <p>Decisions and tool executions will appear here.</p>}
        {events.map(({ eventType, payloadHash }, index) => (
          <div key={index}><span>{eventType}</span><code>{payloadHash.slice(0, 12)}</code></div>
        ))}
      </div>
    </div>
  );
}
