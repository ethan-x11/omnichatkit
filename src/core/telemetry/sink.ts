export type TelemetrySpanName =
  | "chat.session.rehydrate" | "chat.stream" | "tool.execution" | "a2ui.message.validate" | "a2ui.message.apply";

export type TelemetryMetricName =
  | "chat.session.cache_hit" | "chat.stream.ttft_ms" | "chat.stream.tokens_per_sec"
  | "chat.stream.cleanup_error" | "chat.session.title_error" | "ui.render.error_count"
  | "tool.execution.duration_ms" | "tool.status.count" | "a2ui.message.validate_ms"
  | "a2ui.message.apply_ms" | "a2ui.frame.dropped_count" | "ui.motion.frame_drop_count";

export interface TelemetrySpan {
  end(): void;
}

export interface AuditEvent {
  readonly timestamp: number;
  readonly sessionId: string;
  readonly actor: string;
  readonly eventType: "approve" | "reject" | "edit-args" | "tool-execution" | "action" | "openUrl";
  readonly payloadHash: string;
}

export interface TelemetrySink {
  startSpan(name: TelemetrySpanName, attributes?: Record<string, string | number | boolean>): TelemetrySpan;
  recordMetric(name: TelemetryMetricName, value: number, attributes?: Record<string, string | number>): void;
  recordAudit?(event: AuditEvent): void;
}

const inactiveSpan: TelemetrySpan = Object.freeze({ end() { /* No exporter configured. */ } });

/** Forward only the audit envelope. Raw payloads must stay out of telemetry. */
export function createTelemetry(sink?: TelemetrySink): Required<TelemetrySink> {
  return {
    startSpan: (name, attributes) => sink?.startSpan(name, attributes) ?? inactiveSpan,
    recordMetric(name, value, attributes) {
      sink?.recordMetric(name, value, attributes);
    },
    recordAudit({ timestamp, sessionId, actor, eventType, payloadHash }) {
      sink?.recordAudit?.(Object.freeze({ timestamp, sessionId, actor, eventType, payloadHash }));
    },
  };
}
