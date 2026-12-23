import { useState } from "react";
import { MessageErrorBoundary, OmniChatProvider, SurfaceErrorBoundary, ToolCallErrorBoundary } from "omnichatkit";
import type { TelemetrySink, TransportAdapter } from "omnichatkit/core";
import { Button } from "omnichatkit/ui";
import styles from "./provider.module.css";

function Example({ label, children }: { label: string; children: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) throw new TypeError("Simulated failure");
  return (
    <div className={styles.sample}>
      <span>{children}</span>
      <Button variant="outline" onClick={() => { setBroken(true); }}>Fail {label}</Button>
    </div>
  );
}

export function RecoveryLab({ transport }: { transport: TransportAdapter }) {
  const [tool, setTool] = useState(0);
  const [count, setCount] = useState(0);
  const [telemetry] = useState<TelemetrySink>(() => ({
    startSpan: () => ({ end() { /* This panel only displays error metrics. */ } }),
    recordMetric(name, value) {
      if (name === "ui.render.error_count") setCount(previous => previous + value);
    },
  }));
  return (
    <section className={styles.panel + " " + styles.recovery} aria-label="Renderer recovery">
      <OmniChatProvider config={{ transport, telemetry }}>
        <h2>Renderer recovery<output>{count} {count === 1 ? "error" : "errors"} recorded</output></h2>
        <div className={styles.examples}>
          <article>
            <h3>Message</h3>
            <MessageErrorBoundary>
              <Example label="message">Your reservation is confirmed.</Example>
            </MessageErrorBoundary>
          </article>
          <article>
            <h3>Tool call</h3>
            <ToolCallErrorBoundary resetKey={tool} fallback={
              <div className={styles.sample}>
                <span>Standard view · 4 seats available</span>
                <Button variant="outline" onClick={() => { setTool(value => value + 1); }}>Restore tool</Button>
              </div>
            }>
              <Example label="tool">Custom view · 4 seats available</Example>
            </ToolCallErrorBoundary>
          </article>
          <article>
            <h3>Surface</h3>
            <SurfaceErrorBoundary title="Seat assignment">
              <Example label="surface">Car 2 · Seat 12A</Example>
            </SurfaceErrorBoundary>
          </article>
        </div>
      </OmniChatProvider>
    </section>
  );
}
