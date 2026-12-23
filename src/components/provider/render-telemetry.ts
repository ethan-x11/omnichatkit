import { Component, createContext } from "react";
import type { TelemetrySink } from "../../core/telemetry/sink";

export const RenderTelemetry = createContext<TelemetrySink | undefined>(undefined);

// Thrown values, component stacks, IDs and user-provided error names can contain private data.
export function category(error: unknown) {
  try {
    if (error instanceof TypeError) return "TypeError";
    if (error instanceof RangeError) return "RangeError";
    if (error instanceof ReferenceError) return "ReferenceError";
    if (error instanceof SyntaxError) return "SyntaxError";
  } catch {
    // A proxy can reject even a prototype lookup.
    return "Render error";
  }
  return "Render error";
}

function exporterFailed() {
  console.warn("OmniChatKit could not record a UI error metric.");
}

export abstract class TrackedBoundary<Props, State> extends Component<Props, State> {
  static contextType = RenderTelemetry;
  declare context: TelemetrySink | undefined;
  protected abstract readonly boundary: "message" | "tool" | "surface";

  componentDidCatch(error: unknown) {
    this.report(error, "render");
  }

  protected report(error: unknown, phase: "render" | "reload") {
    if (!this.context) return;
    try {
      const sink: { recordMetric: (...args: Parameters<TelemetrySink["recordMetric"]>) => unknown } = this.context;
      const result = sink.recordMetric("ui.render.error_count", 1, {
        boundary: this.boundary, category: category(error), phase,
      });
      // A host can supply an async implementation of the void-returning sink.
      void Promise.resolve(result).catch(exporterFailed);
    } catch {
      exporterFailed();
    }
  }
}
