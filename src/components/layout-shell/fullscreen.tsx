import { Maximize2, Minimize2 } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { Button } from "../../ui/forms";
import type { ManagerCustomization } from "../customization";
import { measureLayouts } from "./use-layout-width";

/** Filling the window moves the chat between browser layers, which drops focus. Call `restore` once it has moved. */
export function useFullscreen(available: boolean) {
  const [wanted, setWanted] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const focused = useRef<HTMLElement | null>(null);
  const reading = useRef(0);
  const messages = () => button.current?.closest('[data-slot="oc-omni-chat"], [data-slot="oc-layout-body"]')
    ?.querySelector('[data-slot="oc-viewport"]');
  if (wanted && !available) setWanted(false);
  return {
    full: wanted && available,
    button,
    set: (next: boolean) => {
      const { activeElement } = document;
      // Safari does not focus a clicked button.
      focused.current = activeElement instanceof HTMLElement && activeElement !== document.body ? activeElement : button.current;
      const view = messages();
      const { scrollTop = 0, clientHeight = 0, scrollHeight = 0 } = view ?? {};
      // A window that shows more of the chat can cut the position short. Keep the old one unless the reader scrolled up.
      if (next || scrollTop + clientHeight < scrollHeight - 1) reading.current = scrollTop;
      setWanted(next);
    },
    restore: () => {
      const target = focused.current;
      if (!target) return;
      target.focus({ preventScroll: true });
      focused.current = null;
      measureLayouts();
      requestAnimationFrame(() => {
        // The session list beside a wide chat is gone in a narrow one, and its focused button with it.
        if (!target.isConnected) button.current?.focus({ preventScroll: true });
        const view = messages();
        if (view && view.scrollTop < reading.current) view.scrollTop = reading.current;
      });
    },
  };
}

interface FullscreenToggleProps extends ManagerCustomization {
  full: boolean;
  button: RefObject<HTMLButtonElement | null>;
  set: (next: boolean) => void;
}

export function FullscreenToggle({ full, button, set, components = {}, classNames = {} }: FullscreenToggleProps) {
  const { FullscreenButton = "button" } = components;
  const Icon = full ? Minimize2 : Maximize2;
  const label = full ? "Exit full screen" : "Full screen";
  return <Button ref={button} variant="borderless" asChild>
    <FullscreenButton type="button" className={classNames.fullscreenButton}
      aria-label={label} title={label} onClick={() => { set(!full); }}>
      <Icon size={17} aria-hidden />
    </FullscreenButton>
  </Button>;
}
