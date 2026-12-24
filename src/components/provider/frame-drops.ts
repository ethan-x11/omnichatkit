import type { TelemetrySink } from "../../core/telemetry/sink";

/** Counts the frames missed at 60 fps until the returned function reports them. */
export function trackFrameDrops(telemetry: TelemetrySink) {
  let last = 0;
  let dropped = 0;
  let frame = requestAnimationFrame(tick);
  function tick(time: number) {
    if (last) dropped += Math.max(0, Math.round((time - last) * 0.06) - 1);
    last = time;
    frame = requestAnimationFrame(tick);
  }
  // Hidden tabs pause animation frames, so that time says nothing about rendering.
  const reset = () => { last = 0; };
  document.addEventListener("visibilitychange", reset);
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", reset);
    telemetry.recordMetric("ui.motion.frame_drop_count", dropped);
  };
}
