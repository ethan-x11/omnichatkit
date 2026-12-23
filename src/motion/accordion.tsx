import type { ComponentPropsWithRef } from "react";
import { useOmniMotion } from "./provider";

export interface MotionAccordionProps extends ComponentPropsWithRef<"div"> {
  open: boolean;
}

/** Controlled panel. Connect a trigger with aria-controls and aria-expanded.
 * Content stays mounted during reversals and leaves the tab order immediately on close. */
export function MotionAccordion({ open, children, style, ...props }: MotionAccordionProps) {
  const { tokens } = useOmniMotion();
  return (
    <div {...props} data-slot="oc-motion-accordion" inert={!open} aria-hidden={!open}
      style={{ ...style, display: "grid", gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0, transition: tokens.accordion }}>
      <div style={{ minHeight: 0, overflow: "hidden" }}>{children}</div>
    </div>
  );
}
