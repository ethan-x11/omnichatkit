import { MessageCircle, X } from "lucide-react";
import { domMax, LayoutGroup, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { Activity, useLayoutEffect, useRef, type ReactElement, type ReactNode } from "react";
import { useLayoutTokens } from "../../motion/provider";
import { Button } from "../../ui/forms";
import { TabPanels } from "../../ui/navigation";
import { modalKeys, useOverlay } from "../../ui/overlays";
import { BrandIcon, Heading } from "./heading";
import { useLayoutWidth } from "./use-layout-width";

export type ChatDisplayMode = "embedded" | "floating" | "drawer" | "sheet" | "inline-drawer" | "inline-sheet";
export type DockPosition = "left" | "right" | "top" | "bottom";

export interface LayoutShellProps {
  mode?: ChatDisplayMode;
  dockPosition?: DockPosition;
  title?: string;
  /** Second line of the panel header. */
  subtitle?: ReactNode;
  /** Logo in the panel header and the built-in open button. Decorative, because the title names the chat. */
  icon?: ReactNode;
  /** Buttons or links in the panel header, before Close. */
  headerActions?: ReactNode;
  headerClassName?: string | undefined;
  children: ReactNode;
  /** Sibling app content. Inline panels share the available space with it. */
  host?: ReactNode;
  /** Optional embedded SessionManager and docked canvas. */
  sessions?: ReactNode;
  /** Pass null while waiting for a canvas to keep the chat and its draft mounted. */
  canvas?: ReactNode;
  /** A focusable button that accepts forwarded props and a ref. */
  trigger?: ReactElement;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

export function LayoutShell(props: LayoutShellProps) {
  const { mode = "embedded", dockPosition: side = mode.endsWith("drawer") ? "bottom" : "right",
    title = "Chat", icon, children, host, sessions, canvas, trigger, className } = props;
  const state = useOverlay(props);
  const { id, visible: open, change, trigger: launcher } = state;
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const { floating, sheet } = useLayoutTokens();
  const embedded = mode === "embedded";
  const fab = mode === "floating";
  const width = useLayoutWidth(root, fab ? "viewport" : "self");
  const mobile = width < 768;
  const push = mode.startsWith("inline-") && !mobile;
  const modal = !push && (!fab || mobile);

  // Changing the native dialog's modality requires a close/reopen. Keep the draft mounted.
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node || !open) return;
    if (modal) node.showModal();
    else node.show();
    return () => { node.close(); launcher.current?.focus({ preventScroll: true }); };
  }, [embedded, launcher, modal, open]);

  if (embedded) return <div ref={root} className={className} data-slot="oc-layout" data-mode={mode}
    data-narrow={mobile} data-split={width >= 1024}>
    {sessions}
    {canvas === undefined ? children : <TabPanels label={title} split={canvas === null || width >= 1024} items={[
      { value: "chat", title, content: children },
      ...(canvas === null ? [] : [{ value: "canvas", title: "Canvas", content: canvas }]),
    ]} />}
  </div>;

  const travel = side === "left" || side === "top" ? "-100%" : "100%";
  const offset = side === "top" || side === "bottom" ? { y: travel } : { x: travel };
  const hidden = { opacity: 0, ...("type" in sheet.transition && offset) };
  const launch = {
    ref: launcher, "aria-expanded": open, "aria-controls": id, "aria-haspopup": "dialog" as const,
    onClick: () => { change(!open); },
  };
  const button = trigger ? <Button {...launch} asChild>{trigger}</Button> :
    <Button {...launch} aria-label={"Open " + title}>
      {/* An SVG logo loses its gradient when the first copy of its definition is hidden, as this button is while open. */}
      {icon ? !(fab && open) && <BrandIcon>{icon}</BrandIcon> : <MessageCircle size={22} aria-hidden />}{!fab && title}
    </Button>;

  return <div ref={root} className={className} data-slot="oc-layout" data-mode={mode} data-side={side} data-push={push}>
    <div data-slot="oc-layout-host">{!fab && button}{host}</div>
    <LazyMotion features={domMax} strict>
      <LayoutGroup id={id}>
        <m.div data-slot="oc-layout-frame" data-open={open}
          {...(fab && !mobile && { layoutId: "chat", transition: floating.transition })}>
          {fab && <div hidden={open}>{button}</div>}
          <dialog ref={panel} id={id} aria-label={title} aria-modal={modal} data-slot="oc-layout-panel"
            onCancel={event => { event.preventDefault(); change(false); }}
            onKeyDown={event => {
              if (modal) modalKeys(event, state);
              else if (!event.defaultPrevented && event.key === "Escape") change(false);
            }}
            onClick={event => { if (modal && event.target === event.currentTarget) change(false); }}>
            <m.div data-slot="oc-layout-body" initial={false} {...(!fab && {
              animate: open ? { opacity: 1, x: 0, y: 0 } : hidden,
              transition: open ? sheet.transition : { duration: 0 },
            })}>
              <Activity mode={open ? "visible" : "hidden"}>
                <Heading {...props}>
                  <Button variant="borderless" aria-label={"Close " + title} onClick={() => { change(false); }}>
                    <X size={19} aria-hidden />
                  </Button>
                </Heading>
                {children}
              </Activity>
            </m.div>
          </dialog>
        </m.div>
      </LayoutGroup>
    </LazyMotion>
  </div>;
}
