import { Slot, Slottable } from "@radix-ui/react-slot";
import { useEffect, useEffectEvent, useState, type ComponentPropsWithRef } from "react";
import { twMerge } from "tailwind-merge";

export interface ToastProps extends ComponentPropsWithRef<"div"> {
  asChild?: boolean;
  /** Omit for an initially visible, self-dismissing notification. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Milliseconds of uninterrupted display. Zero keeps the toast open until dismissed. */
  duration?: number;
  dismissLabel?: string;
}

export function Toast({ open, onOpenChange, duration = 5000, ...props }: ToastProps) {
  const [visible, setVisible] = useState(true);
  if (!Number.isFinite(duration) || duration < 0 || duration > 2147483647) {
    throw new RangeError("Toast duration must be between 0 and 2147483647 milliseconds");
  }
  function dismiss() {
    if (open === undefined) setVisible(false);
    onOpenChange?.(false);
  }
  return (open ?? visible) ? <Notification {...props} duration={duration} dismiss={dismiss} /> : null;
}

function Notification({
  asChild, children, className, duration, dismiss, dismissLabel = "Dismiss notification",
  onMouseEnter, onMouseLeave, onFocus, onBlur, onKeyDown, role = "status", ...props
}: Omit<ToastProps, "open" | "onOpenChange"> & { duration: number; dismiss: () => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const expire = useEffectEvent(dismiss);
  useEffect(() => {
    if (hovered || focused || !duration) return;
    const timer = setTimeout(() => { expire(); }, duration);
    return () => { clearTimeout(timer); };
  }, [duration, hovered, focused]);

  const Root = asChild ? Slot : "div";
  return (
    <Root {...props} role={role} className={twMerge(className)} data-slot="oc-toast"
      onMouseEnter={event => { setHovered(true); onMouseEnter?.(event); }}
      onMouseLeave={event => { setHovered(false); onMouseLeave?.(event); }}
      onFocus={event => { setFocused(true); onFocus?.(event); }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        onBlur?.(event);
      }}
      onKeyDown={event => {
        onKeyDown?.(event);
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.stopPropagation();
          dismiss();
        }
      }}>
      <Slottable>{children}</Slottable>
      <button type="button" data-slot="oc-toast-close" aria-label={dismissLabel} onClick={dismiss}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </Root>
  );
}
