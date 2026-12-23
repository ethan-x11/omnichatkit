import { domAnimation, LayoutGroup, LazyMotion, MotionConfig } from "motion/react";
import { createContext, useCallback, useContext, useId, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { createMotionTokens, type MotionPreset, type MotionTokens } from "./tokens";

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
  readonly tokens: MotionTokens;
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

export function useLayoutTokens() {
  const motion = useContext(OmniMotionContext);
  const reduced = useMotionPreference();
  return motion?.tokens ?? createMotionTokens("fluid", reduced);
}

export function OmniMotionProvider({ children, instanceId, preset = "fluid" }: OmniMotionProviderProps) {
  const generatedId = useId();
  const id = instanceId ?? generatedId;
  const prefersReduced = useMotionPreference();
  const state = useMemo(() => ({
    instanceId: id, preset, reducedMotion: prefersReduced, tokens: createMotionTokens(preset, prefersReduced),
  }), [id, preset, prefersReduced]);

  if (typeof id !== "string" || !id.trim()) throw new TypeError("OmniMotionProvider requires a nonempty instanceId");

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
