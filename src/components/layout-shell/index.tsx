import { MessageCircle, X } from "lucide-react";
import { domMax, LayoutGroup, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { Activity, useLayoutEffect, useRef, type ReactElement, type ReactNode } from "react";
import { useLayoutTokens } from "../../motion/provider";
import { Button } from "../../ui/forms";
import { TabPanels } from "../../ui/navigation";
import { modalKeys, useOverlay } from "../../ui/overlays";
import type { ManagerCustomization } from "../customization";
import { FullscreenToggle, useFullscreen } from "./fullscreen";
import { BrandIcon, Heading } from "./heading";
import { useLayoutWidth } from "./use-layout-width";

export type ChatDisplayMode = "embedded" | "floating" | "drawer" | "sheet" | "inline-drawer" | "inline-sheet";
export type DockPosition = "left" | "right" | "top" | "bottom";

export interface LayoutShellProps extends ManagerCustomization {
  mode?: ChatDisplayMode;
  dockPosition?: DockPosition;
  title?: string;
  /** Second line of the panel header. */
  subtitle?: ReactNode;
  /** Logo in the panel header and the built-in open button. Decorative, because the title names the chat. */
  icon?: ReactNode;
  /** Buttons or links in the panel header, before the built-in icons. */
  headerActions?: ReactNode;
  /** Show an icon in the panel header that fills the browser window. Defaults to true. */
  showFullscreen?: boolean;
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
  return <Shell {...props} />;
}

interface ShellProps extends Omit<LayoutShellProps, "children"> {
  /** A panel can hand its own buttons to the header that its content brings. */
  children: ReactNode | ((fullscreen: ReactNode, close: ReactNode) => ReactNode);
  /** Header of an embedded layout, above the chat and beside the sessions. Null keeps its place, so the chat stays mounted. */
  heading?: ReactNode;
}

/** The layout with room for the header of OmniChat. */
export function Shell({ heading, ...props }: ShellProps) {
  const { mode = "embedded", dockPosition: side = mode.endsWith("drawer") ? "bottom" : "right",
    title = "Chat", icon, children, host, sessions, canvas, trigger, className, showFullscreen = true, components, classNames } = props;
  const state = useOverlay(props);
  const { id, visible: open, change, trigger: launcher } = state;
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const { floating, sheet } = useLayoutTokens();
  const embedded = mode === "embedded";
  const fab = mode === "floating";
  const width = useLayoutWidth(root, fab ? "viewport" : "self");
  const mobile = width < 768;
  const push = mode.startsWith("inline-") && !mobile;
  // A floating chat already fills a small window.
  const expandable = showFullscreen && !embedded && !(fab && mobile);
  const { full, restore, ...fullscreen } = useFullscreen(expandable && open);
  const modal = full || (!push && (!fab || mobile));
  // The frame of a closed floating chat is its round button.
  const box = open ? classNames?.panel : undefined;
  function leave() {
    if (full) fullscreen.set(false);
    else change(false);
  }

  // Changing the native dialog's modality requires a close/reopen. Keep the draft mounted.
  useLayoutEffect(() => {
    const node = panel.current;
    const style = content.current?.style;
    if (!node || !style || !open) return;
    // Opening scrolls to the control that gets the focus. Before the slide that is outside the panel,
    // so the panel would scroll there instead of sliding, or the page would move.
    const { transform } = style;
    style.transform = "none";
    if (modal) node.showModal();
    else node.show();
    style.transform = transform;
    return () => { node.close(); launcher.current?.focus({ preventScroll: true }); };
  }, [embedded, launcher, modal, open]);
  useLayoutEffect(restore, [full]);

  if (embedded) {
    const chat = typeof children === "function" ? children(null, null) : children;
    const body = canvas === undefined ? chat : <TabPanels label={title} split={canvas === null || width >= 1024} items={[
      { value: "chat", title, content: chat },
      ...(canvas === null ? [] : [{ value: "canvas", title: "Canvas", content: canvas }]),
    ]} />;
    return <div ref={root} className={className} data-slot="oc-layout" data-mode={mode}
      data-narrow={mobile} data-split={width >= 1024}>
      {sessions}
      {heading === undefined ? body : <div data-slot="oc-layout-main">{heading}{body}</div>}
    </div>;
  }

  const travel = side === "left" || side === "top" ? "-100%" : "100%";
  const offset = side === "top" || side === "bottom" ? { y: travel } : { x: travel };
  const hidden = { opacity: 0, ...("type" in sheet.transition && offset) };
  const launch = {
    ref: launcher, "aria-expanded": open, "aria-controls": id, "aria-haspopup": "dialog" as const,
    onClick: () => { change(!open); },
  };
  const toggle = expandable && <FullscreenToggle {...fullscreen} full={full} {...(components && { components })}
    {...(classNames && { classNames })} />;
  const close = <Button variant="borderless" aria-label={"Close " + title} onClick={() => { change(false); }}>
    <X size={19} aria-hidden />
  </Button>;
  const button = trigger ? <Button {...launch} asChild>{trigger}</Button> :
    <Button {...launch} aria-label={"Open " + title}>
      {/* An SVG logo loses its gradient when the first copy of its definition is hidden, as this button is while open. */}
      {icon ? !(fab && open) && <BrandIcon>{icon}</BrandIcon> : <MessageCircle size={22} aria-hidden />}{!fab && title}
    </Button>;

  return <div ref={root} className={className} data-slot="oc-layout" data-mode={mode} data-side={side} data-push={push}
    data-full={full || undefined}>
    <div data-slot="oc-layout-host">{!fab && button}{host}</div>
    <LazyMotion features={domMax} strict>
      <LayoutGroup id={id}>
        <m.div data-slot="oc-layout-frame" data-open={open} className={modal ? undefined : box}
          {...(fab && !mobile && !full && { layoutId: "chat", transition: floating.transition })}>
          {fab && <div hidden={open}>{button}</div>}
          <dialog ref={panel} id={id} aria-label={title} aria-modal={modal} data-slot="oc-layout-panel" className={modal ? box : undefined}
            onCancel={event => { event.preventDefault(); leave(); }}
            onKeyDown={event => {
              if (modal) modalKeys(event, { change: leave });
              else if (!event.defaultPrevented && event.key === "Escape") change(false);
            }}
            onClick={event => { if (modal && event.target === event.currentTarget) change(false); }}>
            <m.div ref={content} data-slot="oc-layout-body" initial={false} {...(!fab && {
              animate: open ? { opacity: 1, x: 0, y: 0 } : hidden,
              transition: open ? sheet.transition : { duration: 0 },
            })}>
              <Activity mode={open ? "visible" : "hidden"}>
                {typeof children === "function" ? children(toggle, close) : <>
                  <Heading {...props} controls={toggle}>{close}</Heading>
                  {children}
                </>}
              </Activity>
            </m.div>
          </dialog>
        </m.div>
      </LayoutGroup>
    </LazyMotion>
  </div>;
}
