import { useOmniMotion } from "./provider";

/** A text alternative stays visible even when the spinner stops. */
export function RunningStatus({ label = "Running..." }: { label?: string }) {
  const { preset, reducedMotion } = useOmniMotion();
  const mode = reducedMotion && preset !== "none" ? "minimal" : preset;
  return <span role="status" data-slot="oc-running" data-motion={mode}>{label}</span>;
}
