const presets = ["fluid", "snappy", "minimal", "none"] as const;
export type MotionPreset = typeof presets[number];

type Spring = { type: "spring"; stiffness: number; damping: number; mass: number };
type Fade = { duration: number; ease?: "easeOut" };
type Target = { opacity: number; x?: string | number; y?: string | number; scale?: number };
interface Entrance {
  initial: Target | false;
  animate: Target;
  exit: Target;
  transition: Spring | Fade;
}

export interface MotionTokens {
  press: { whileTap: { scale?: number; opacity?: number }; transition: Spring | Fade };
  morph: Entrance & { transition: { opacity?: Fade } };
  /** CSS transition for the opacity of a separate focus ring. */
  focus: string;
  drawer: Entrance;
  sheet: Entrance;
  modal: Entrance;
  backdrop: Entrance;
  floating: { transition: Spring | Fade };
  canvas: Entrance;
  popover: Entrance;
  message: Entrance;
  /** CSS transition for the grid wrapper. */
  accordion: string;
  tab: { transition: Spring | Fade };
  a2ui: Entrance;
}

const instant = Object.freeze({ duration: 0 });
const accordionTiming = "220ms cubic-bezier(0.22, 1, 0.36, 1)";

/** Motion props for motion/react-m, plus CSS transitions for a focus overlay and accordion.
 * Supply layoutId for shared elements and use initial={false} for historical messages. */
export function createMotionTokens(motionPreset: MotionPreset = "fluid", reducedMotion = false): MotionTokens {
  if (!presets.includes(motionPreset)) throw new RangeError("Unsupported OmniMotionProvider preset");

  const off = motionPreset === "none";
  const spatial = !off && !reducedMotion && motionPreset !== "minimal";
  const fade = off ? instant : { duration: reducedMotion ? 0.1 : 0.12 };
  const spring = (stiffness: number, damping: number, mass: number): Spring => ({
    type: "spring", stiffness: stiffness * (motionPreset === "snappy" ? 1.35 : 1), damping, mass,
  });

  function entrance(
    start: { x?: string; y?: string | number; scale?: number },
    end: { x?: number; y?: number; scale?: number },
    transition: Spring | Fade,
    skipReduced = false,
  ): Entrance {
    const skip = off || (skipReduced && reducedMotion);
    const hidden = { ...(spatial && start), opacity: 0 };
    return {
      initial: skip ? false : hidden,
      animate: { ...(spatial && end), opacity: 1 },
      exit: hidden,
      transition: skip ? instant : spatial ? transition : fade,
    };
  }

  const morph = entrance({ scale: 0.8 }, { scale: 1 }, spring(460, 30, 0.7));
  const slide = spring(380, 36, 1);
  return {
    press: {
      whileTap: spatial ? { scale: 0.97 } : off ? {} : { opacity: 0.8 },
      transition: spatial ? spring(520, 32, 0.8) : fade,
    },
    morph: {
      ...morph,
      transition: spatial ? { ...morph.transition, opacity: { duration: 0.14 } } : fade,
    },
    // Fade a static outline or shadow on its own layer to avoid animating paint properties.
    focus: off ? "none" : "opacity 120ms cubic-bezier(0.2, 0, 0, 1)",
    drawer: entrance({ y: "100%" }, { y: 0 }, slide),
    sheet: entrance({ x: "100%" }, { x: 0 }, slide),
    modal: entrance({ y: 8 }, { y: 0 }, slide),
    backdrop: entrance({}, {}, { duration: 0.18, ease: "easeOut" }),
    floating: { transition: spatial ? spring(340, 32, 1) : instant },
    canvas: entrance({ x: "100%" }, { x: 0 }, spring(320, 34, 1)),
    popover: entrance({ scale: 0.96 }, { scale: 1 }, spring(440, 34, 0.8)),
    message: entrance({ y: 8 }, { y: 0 }, spring(360, 34, 0.9), true),
    accordion: spatial
      ? `grid-template-rows ${accordionTiming}, opacity ${accordionTiming}`
      : off ? "none" : "opacity 120ms",
    tab: { transition: spatial ? spring(420, 36, 0.9) : instant },
    a2ui: entrance({ scale: 0.98 }, { scale: 1 }, spring(380, 35, 0.9), true),
  };
}
