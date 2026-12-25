import { useLayoutEffect, useState, type RefObject } from "react";

const moved = "oc-layout-moved";

/** A ResizeObserver reports a move one frame late, which would paint the old layout at the new size. */
export function measureLayouts() {
  window.dispatchEvent(new Event(moved));
}

/** Floating panels follow the viewport. Inline and embedded panes follow the smaller available width. */
export function useLayoutWidth(root: RefObject<HTMLElement | null>, scope: "self" | "parent" | "viewport") {
  const [width, setWidth] = useState(1024);
  useLayoutEffect(() => {
    const node = scope === "viewport" ? null : scope === "parent" ? root.current?.parentElement : root.current;
    function measure() {
      setWidth(Math.min(node?.clientWidth || window.innerWidth, window.innerWidth));
    }
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (node) observer?.observe(node);
    window.addEventListener("resize", measure);
    window.addEventListener(moved, measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener(moved, measure);
    };
  }, [root, scope]);
  return width;
}
