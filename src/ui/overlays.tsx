import { Slot } from "@radix-ui/react-slot";
import {
  useEffectEvent, useId, useImperativeHandle, useLayoutEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent, type ReactNode, type Ref,
} from "react";
import { twMerge } from "tailwind-merge";

export interface OverlayProps {
  /** With asChild, pass one focusable trigger that forwards its ref and events. */
  trigger: ReactNode;
  asChild?: boolean;
  children?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  style?: CSSProperties;
}

interface PanelProps extends OverlayProps {
  title: string;
  description?: string;
  closeLabel?: string;
  headerAction?: ReactNode;
}

export interface DialogProps extends PanelProps {
  ref?: Ref<HTMLDialogElement>;
}

export interface SheetProps extends DialogProps {
  side?: "left" | "right";
}

export type DrawerProps = DialogProps;
export interface PopoverProps extends PanelProps {
  align?: "center" | "end";
  ref?: Ref<HTMLDivElement>;
}
export interface TooltipProps extends OverlayProps {
  ref?: Ref<HTMLDivElement>;
}

export function useOverlay({ open, defaultOpen = false, onOpenChange }: Pick<OverlayProps, "open" | "defaultOpen" | "onOpenChange">) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [local, setLocal] = useState(defaultOpen);
  const visible = open ?? local;
  function change(next: boolean) {
    if (visible === next) return;
    if (open === undefined) setLocal(next);
    onOpenChange?.(next);
  }
  return { id, trigger, visible, change };
}

type OverlayState = ReturnType<typeof useOverlay>;

function Trigger({ state, kind, props, catalog }: { state: OverlayState; kind: string; props: OverlayProps; catalog?: string | undefined }) {
  const Root = props.asChild ? Slot : "button";
  return (
    <Root {...(props.asChild ? {} : { type: "button" })} ref={state.trigger}
      data-slot={"oc-" + kind + "-trigger"} data-a2ui={catalog && "ModalTrigger"} aria-haspopup="dialog" aria-expanded={state.visible}
      aria-controls={state.visible ? state.id : undefined}
      onClick={event => { if (!event.defaultPrevented) state.change(!state.visible); }}>
      {props.trigger}
    </Root>
  );
}

function Heading({ title, description, closeLabel = "Close", headerAction, state }: PanelProps & { state: OverlayState }) {
  return (
    <>
      <div data-slot="oc-overlay-heading">
        <h2 id={state.id + "-title"}>{title}</h2>
        {headerAction ?? <button type="button" data-slot="oc-overlay-close" aria-label={closeLabel} onClick={() => { state.change(false); }}>
          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>}
      </div>
      {description && <div id={state.id + "-description"} data-slot="oc-overlay-description">{description}</div>}
    </>
  );
}

export function modalKeys(event: KeyboardEvent<HTMLElement>, state: Pick<OverlayState, "change">) {
  if (event.defaultPrevented) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    state.change(false);
  }
  if (event.key !== "Tab") return;
  // showModal makes the background inert, but Tab can still escape to browser chrome.
  const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    "button, input, select, textarea, a[href], [tabindex], [contenteditable=true]",
  )).filter(node => node.tabIndex >= 0 && !node.matches(":disabled, [inert] *") &&
    node.getClientRects().length && getComputedStyle(node).visibility === "visible");
  const first = controls[0];
  const last = controls.at(-1);
  if (event.target === (event.shiftKey ? first : last) || (event.shiftKey && event.target === event.currentTarget)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

function DrawerHandle({ state }: { state: OverlayState }) {
  const start = useRef<number | null>(null);
  return (
    <div data-slot="oc-drawer-handle" aria-hidden="true"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        start.current = event.clientY;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={event => {
        if (event.isPrimary && start.current !== null && event.clientY - start.current >= 48) state.change(false);
        start.current = null;
      }}
      onPointerCancel={() => { start.current = null; }} />
  );
}

/** JSX allows data attributes on Dialog without declaring them. Forward the one that marks a catalog Modal. */
type ModalProps = SheetProps & { kind: "dialog" | "sheet" | "drawer"; "data-a2ui"?: string };

function Modal({ kind, "data-a2ui": catalog, ...props }: ModalProps) {
  const state = useOverlay(props);
  const { id, trigger, visible } = state;
  const panel = useRef<HTMLDialogElement>(null);
  useImperativeHandle<HTMLDialogElement | null, HTMLDialogElement | null>(props.ref, () => panel.current, [visible]);

  useLayoutEffect(() => {
    const node = panel.current;
    if (!visible || !node) return;
    const opener = trigger.current;
    node.showModal();
    return () => {
      node.close();
      opener?.focus({ preventScroll: true });
    };
  }, [visible, trigger]);

  return (
    <>
      <Trigger state={state} kind={kind} props={props} catalog={catalog} />
      {visible && (
        <dialog ref={panel} id={id} aria-modal="true" aria-labelledby={id + "-title"}
          aria-describedby={props.description ? id + "-description" : undefined}
          data-slot={"oc-" + kind} data-a2ui={catalog} data-side={kind === "sheet" ? props.side ?? "right" : undefined}
          className={twMerge(props.className)} style={props.style}
          onKeyDown={event => { modalKeys(event, state); }}
          onCancel={event => { event.preventDefault(); state.change(false); }}
          onClose={event => { if (!event.currentTarget.open) state.change(false); }}
          onClick={event => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom) state.change(false);
          }}>
          {kind === "drawer" && <DrawerHandle state={state} />}
          <Heading {...props} state={state} />
          {props.children}
        </dialog>
      )}
    </>
  );
}

export function Dialog(props: DialogProps) {
  return <Modal {...props} kind="dialog" />;
}

export function Sheet(props: SheetProps) {
  return <Modal {...props} kind="sheet" />;
}

export function Drawer(props: DrawerProps) {
  return <Modal {...props} kind="drawer" />;
}

function placePopup(node: HTMLElement, trigger: HTMLElement, preferTop: boolean, end: boolean) {
  const anchor = trigger.getBoundingClientRect();
  const { width, height } = node.getBoundingClientRect();
  const viewport = node.ownerDocument.documentElement;
  const below = viewport.clientHeight - anchor.bottom;
  const above = anchor.top;
  const top = (preferTop ? above >= height + 16 : below < height + 16) && above > 0 &&
    (above >= height + 16 || above > below);
  const x = end ? anchor.right - width : anchor.left + (anchor.width - width) / 2;
  const y = top ? anchor.top - height - 8 : anchor.bottom + 8;
  node.style.left = String(Math.max(8, Math.min(x, viewport.clientWidth - width - 8))) + "px";
  node.style.top = String(Math.max(8, Math.min(y, viewport.clientHeight - height - 8))) + "px";
}

type PopupProps = Omit<OverlayProps, "trigger"> & {
  ref?: Ref<HTMLDivElement>;
  align?: "center" | "end";
  /** An opener elsewhere on the page. Focus then starts on the popup itself. */
  anchor?: HTMLElement | null;
};

export function usePopup({ anchor, ...props }: PopupProps, tooltip: boolean) {
  const end = props.align === "end";
  const state = useOverlay(props);
  const { trigger, visible } = state;
  const panel = useRef<HTMLDivElement>(null);
  useImperativeHandle<HTMLDivElement | null, HTMLDivElement | null>(props.ref, () => panel.current, [visible]);
  const dismiss = useEffectEvent(() => { state.change(false); });

  useLayoutEffect(() => {
    const node = panel.current;
    const opener = anchor === undefined ? trigger.current : anchor;
    if (!visible || !node || !opener) return;
    const doc = node.ownerDocument;
    const reposition = () => { placePopup(node, opener, tooltip, end); };
    function outside(event: Event) {
      const path = event.composedPath();
      if (node && opener && !path.includes(node) && !path.includes(opener)) dismiss();
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      dismiss();
    }
    // Native top-layer positioning keeps inherited tokens even under overflow: hidden.
    node.showPopover();
    reposition();
    if (anchor) node.focus({ preventScroll: true });
    else if (!tooltip) node.querySelector<HTMLButtonElement>('button:not(:disabled):not([tabindex="-1"])')?.focus({ preventScroll: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(reposition);
    observer?.observe(node);
    observer?.observe(opener);
    window.addEventListener("resize", reposition);
    doc.addEventListener("scroll", reposition, true);
    doc.addEventListener("pointerdown", outside, true);
    doc.addEventListener("focusin", outside);
    doc.addEventListener("keydown", escape);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", reposition);
      doc.removeEventListener("scroll", reposition, true);
      doc.removeEventListener("pointerdown", outside, true);
      doc.removeEventListener("focusin", outside);
      doc.removeEventListener("keydown", escape);
      // React may have removed the focused panel before layout cleanup runs.
      const restore = !tooltip && (node.contains(doc.activeElement) || doc.activeElement === doc.body);
      node.hidePopover();
      if (restore) opener.focus({ preventScroll: true });
    };
  }, [visible, tooltip, trigger, anchor, end]);
  return { state, panel };
}

export function Popover(props: PopoverProps) {
  const { state, panel } = usePopup(props, false);
  const { id } = state;
  return (
    <>
      <Trigger state={state} kind="popover" props={props} />
      {state.visible && (
        <div ref={panel} id={id} role="dialog" popover="manual" data-slot="oc-popover"
          className={twMerge(props.className)} style={props.style} aria-labelledby={id + "-title"}
          aria-describedby={props.description ? id + "-description" : undefined}
          onKeyDown={event => {
            if (event.key === "Escape" && !event.defaultPrevented) {
              event.preventDefault();
              state.change(false);
            }
          }}>
          <Heading {...props} state={state} />
          {props.children}
        </div>
      )}
    </>
  );
}

export function Tooltip(props: TooltipProps) {
  const { state, panel } = usePopup(props, true);
  const Root = props.asChild ? Slot : "button";
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => { clearTimeout(timer.current); };
  useLayoutEffect(() => cancel, [state.visible]);
  function leave() {
    cancel();
    timer.current = setTimeout(() => {
      if (!state.trigger.current?.matches(":focus-visible")) state.change(false);
    }, 150);
  }
  return (
    <>
      <Root {...(props.asChild ? {} : { type: "button" })} ref={state.trigger}
        data-slot="oc-tooltip-trigger" aria-describedby={state.visible ? state.id : undefined}
        onKeyDown={event => {
          if (state.visible && event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            state.change(false);
          }
        }}
        onFocus={() => { state.change(true); }} onBlur={() => { state.change(false); }}
        onMouseEnter={() => { cancel(); state.change(true); }} onMouseLeave={leave}>
        {props.trigger}
      </Root>
      {state.visible && (
        <div ref={panel} id={state.id} role="tooltip" popover="manual" data-slot="oc-tooltip"
          className={twMerge(props.className)} style={props.style} onMouseEnter={cancel} onMouseLeave={leave}>
          {props.children}
        </div>
      )}
    </>
  );
}
