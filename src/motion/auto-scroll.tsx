import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useOmniMotion } from "./provider";

const threshold = 48;

export interface AutoScrollProps {
  /** Accessible name of the keyboard-scrollable viewport. */
  "aria-label": string;
  /** Applied to the viewport. Set its block size or max-block-size here. */
  className?: string | undefined;
  children: ReactNode;
  jumpLabel?: string;
  /** Display the accessible name alongside the arrow. */
  showJumpLabel?: boolean | undefined;
  /** Share the scroll element with a windowed list. */
  viewportRef?: RefObject<HTMLDivElement | null>;
}

/** Mount inside ThemeScope and OmniMotionProvider. Appends follow the bottom until the reader scrolls up. */
export function AutoScroll({ children, jumpLabel = "Jump to latest", showJumpLabel, viewportRef, ...props }: AutoScrollProps) {
  const { preset, reducedMotion } = useOmniMotion();
  const local = useRef<HTMLDivElement>(null);
  const viewport = viewportRef ?? local;
  const [pinned, setPinned] = useState(true);
  const following = useRef(true);
  const last = useRef(0);
  const size = useRef("");
  const settled = useRef(0);
  const touchY = useRef(0);
  const frame = useRef<number | undefined>(undefined);

  function follow() {
    if (!following.current || frame.current !== undefined) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      const el = viewport.current;
      if (!el || !following.current) return;
      el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
      last.current = el.scrollTop;
    });
  }

  function cancel() {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
  }

  function pin(value: boolean) {
    following.current = value;
    setPinned(value);
    if (value) follow();
    else cancel();
  }

  function track(el: HTMLElement) {
    const delta = el.scrollTop - last.current;
    last.current = el.scrollTop;
    const box = String(el.clientWidth) + "x" + String(el.clientHeight);
    // For a few frames after a resize the browser moves the content itself, which says nothing about the reader.
    if (size.current && box !== size.current) settled.current = performance.now() + 100;
    size.current = box;
    if (performance.now() < settled.current) return;
    const gap = el.scrollHeight - el.clientHeight - el.scrollTop;
    // Only a return toward the bottom may override explicit upward intent.
    if (delta < 0 && gap > 1) pin(false);
    if (delta > 0 && gap <= threshold) pin(true);
  }

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el?.firstElementChild || !el.lastElementChild) return;
    const anchor = typeof IntersectionObserver !== "undefined" && new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) track(el);
      else follow();
    }, { root: el, rootMargin: `0px 0px ${String(threshold)}px` });
    if (anchor) anchor.observe(el.lastElementChild);
    const resize = typeof ResizeObserver !== "undefined" && new ResizeObserver(() => {
      // Messages hold the wheel only while they can scroll. Otherwise the page would stand still under the pointer.
      el.toggleAttribute("data-scrolls", el.scrollHeight > el.clientHeight + 1);
      follow();
    });
    if (resize) {
      resize.observe(el);
      resize.observe(el.firstElementChild);
    }
    follow();
    return () => {
      if (anchor) anchor.disconnect();
      if (resize) resize.disconnect();
      cancel();
    };
  }, []);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") follow();
  }, [children]);

  return (
    <div data-slot="oc-auto-scroll" data-motion={reducedMotion ? "none" : preset}>
      <div {...props} ref={viewport} role="region" tabIndex={0} data-slot="oc-viewport"
        onScroll={event => { track(event.currentTarget); }}
        onWheel={event => { if (event.deltaY < 0) pin(false); }}
        onTouchStart={event => { touchY.current = event.touches[0]?.clientY ?? 0; }}
        onTouchMove={event => {
          const y = event.touches[0]?.clientY ?? 0;
          if (y > touchY.current) pin(false);
          touchY.current = y;
        }}
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          if (["ArrowUp", "PageUp", "Home"].includes(event.key) || (event.shiftKey && event.key === " ")) pin(false);
          // Dynamic row measurements can interrupt the browser's animated Home scroll.
          if (event.key === "Home" && viewportRef) {
            event.preventDefault();
            event.currentTarget.scrollTop = 0;
          }
        }}>
        <div>{children}</div>
        <div aria-hidden="true" />
      </div>
      {!pinned && <button type="button" data-slot="oc-jump" aria-label={jumpLabel} title={showJumpLabel ? undefined : jumpLabel} onClick={() => {
        viewport.current?.focus({ preventScroll: true });
        pin(true);
      }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v16m-8-8 8 8 8-8" /></svg>
        {showJumpLabel && jumpLabel}
      </button>}
    </div>
  );
}
