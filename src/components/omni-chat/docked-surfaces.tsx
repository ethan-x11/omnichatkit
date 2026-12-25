import { useContext, useLayoutEffect, useRef } from "react";
import { ScrollArea } from "../../ui/navigation";
import { A2UICanvas } from "../a2ui-canvas";
import type { CanvasProcessor, CanvasSurface } from "../a2ui-canvas/surface";
import { ChatOptionsContext } from "../chat-manager/options";

/** Every surface of the chat in order, so that a new one never hides an earlier one. */
export function DockedSurfaces({ processor, surfaces }: { processor: CanvasProcessor; surfaces: readonly CanvasSurface[] }) {
  const { surfaceTitle } = useContext(ChatOptionsContext);
  const pane = useRef<HTMLDivElement>(null);
  const following = useRef<ResizeObserver | undefined>(undefined);
  const newest = surfaces.at(-1)?.surfaceId;
  // Surfaces grow while they stream and load. Keep the start of the newest in view until the reader takes over.
  useLayoutEffect(() => {
    const node = pane.current;
    const first = node?.firstElementChild;
    const last = node?.lastElementChild;
    if (!first || !last || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      node.scrollTop = last.getBoundingClientRect().top - first.getBoundingClientRect().top;
    });
    for (const child of node.children) observer.observe(child);
    following.current = observer;
    return () => { observer.disconnect(); };
  }, [newest]);
  const release = () => { following.current?.disconnect(); };
  return <ScrollArea ref={pane} aria-label="Canvas" data-slot-canvas="docked"
    onFocus={release} onKeyDown={release} onPointerDown={release} onWheel={release}>
    {surfaces.map(({ surfaceId }) => <A2UICanvas key={surfaceId} processor={processor} surfaceId={surfaceId}
      title={surfaceTitle?.(surfaceId) ?? "Canvas"} />)}
  </ScrollArea>;
}
