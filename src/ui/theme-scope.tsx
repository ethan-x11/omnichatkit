import type { ComponentPropsWithRef, CSSProperties } from "react";
import { accentSeedStyle, type AccentSeed } from "./accent-seed";

const themes = ["light", "dark", "high-contrast"] as const;
export type Theme = typeof themes[number];

export interface ThemeScopeProps extends ComponentPropsWithRef<"div"> {
  theme?: Theme;
  seed?: AccentSeed;
  style?: CSSProperties & Partial<Record<`--${string}`, string | number>>;
}

/** Import omnichatkit/styles.css once. Every scope owns its theme and optional accent seed. */
export function ThemeScope({ theme = "light", seed, style, ...props }: ThemeScopeProps) {
  if (!themes.includes(theme)) {
    throw new RangeError("Unsupported OmniChatKit theme");
  }
  return (
    <div
      {...props}
      data-omnichat-root=""
      data-theme={theme}
      style={seed === undefined ? style : { ...style, ...accentSeedStyle(seed) }}
    />
  );
}
