import { domAnimation, LayoutGroup, LazyMotion, MotionConfig } from "motion/react";
import { createContext, useCallback, useContext, useId, useMemo, useSyncExternalStore, type ReactNode } from "react";

const presets = ["fluid", "snappy", "minimal", "none"] as const;
export type MotionPreset = typeof presets[number];

export interface OmniMotionProviderProps {
  /** Stable layout namespace. Changing the ID remounts this instance's layout group. */
  instanceId?: string;
  preset?: MotionPreset;
  reducedMotion?: "user";
  children?: ReactNode;
}

export interface OmniMotionState {
  readonly instanceId: string;
  readonly preset: MotionPreset;
  /** Current system preference, independent of the selected preset. */
  readonly reducedMotion: boolean;
}

const OmniMotionContext = createContext<OmniMotionState | null>(null);
const serverPreference = () => false;

function useMotionPreference() {
  const media = useMemo(() => typeof window === "undefined" || typeof window.matchMedia !== "function"
    ? undefined
    : window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  const subscribe = useCallback((notify: () => void) => {
    media?.addEventListener("change", notify);
    return () => media?.removeEventListener("change", notify);
  }, [media]);

  return useSyncExternalStore(subscribe, () => media?.matches ?? false, serverPreference);
}

export function OmniMotionProvider({ children, instanceId, preset = "fluid" }: OmniMotionProviderProps) {
  const generatedId = useId();
  const id = instanceId ?? generatedId;
  const prefersReduced = useMotionPreference();
  const state = useMemo(() => ({ instanceId: id, preset, reducedMotion: prefersReduced }), [id, preset, prefersReduced]);

  if (typeof id !== "string" || !id.trim()) throw new TypeError("OmniMotionProvider requires a nonempty instanceId");
  if (!presets.includes(preset)) throw new RangeError("Unsupported OmniMotionProvider preset");

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <OmniMotionContext value={state}>
          <LayoutGroup key={id} id={id} inherit={false}>{children}</LayoutGroup>
        </OmniMotionContext>
      </MotionConfig>
    </LazyMotion>
  );
}

export function useOmniMotion(): OmniMotionState {
  const state = useContext(OmniMotionContext);
  if (!state) throw new Error("useOmniMotion must be used inside OmniMotionProvider");
  return state;
}
