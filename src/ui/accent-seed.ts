import type { CSSProperties } from "react";

export interface AccentSeed {
  /** Hue angle in degrees. */
  accentHue: number;
  /** Non-negative OKLCH chroma. Zero yields a neutral accent. */
  accentChroma: number;
}

type SeedStyle = CSSProperties & Record<"--oc-seed-h" | "--oc-seed-c", string>;

/** Apply to the chat root's style prop. Its theme retains control of lightness. */
export function accentSeedStyle({ accentHue, accentChroma }: AccentSeed): SeedStyle {
  if (!Number.isFinite(accentHue) || !Number.isFinite(accentChroma) || accentChroma < 0) {
    throw new RangeError("Expected a finite accent hue and finite non-negative chroma");
  }
  return { "--oc-seed-h": String(accentHue), "--oc-seed-c": String(accentChroma) };
}
