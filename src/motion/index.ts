export {
  OmniMotionProvider, useOmniMotion,
  type OmniMotionProviderProps, type OmniMotionState,
} from "./provider";
export { createMotionTokens, type MotionPreset, type MotionTokens } from "./tokens";
export { MotionAccordion, type MotionAccordionProps } from "./accordion";

/** @internal Entry name used by the package preview. */
export const __entry = "omnichatkit/motion";
