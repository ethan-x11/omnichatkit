import { useContext, useState } from "react";
import { A2UICanvas } from "../a2ui-canvas";
import type { CanvasProcessor, CanvasSurface } from "../a2ui-canvas/surface";
import { ChatOptionsContext } from "../chat-manager/options";

/** Opens the newest surface. A tab the reader picks stays open until another surface arrives. */
export function TabbedSurfaces({ processor, surfaces }: { processor: CanvasProcessor; surfaces: readonly CanvasSurface[] }) {
  const { surfaceTitle } = useContext(ChatOptionsContext);
  const [picked, setPicked] = useState<{ surfaceId: string; known: readonly string[] }>();
  const ids = surfaces.map(item => item.surfaceId);
  const newest = ids.at(-1) ?? "";
  const open = picked?.known.includes(newest) && ids.includes(picked.surfaceId) ? picked.surfaceId : newest;
  return <A2UICanvas mode="tabs" processor={processor}
    surfaces={surfaces.map(({ surfaceId, title }) => ({ surfaceId, title: surfaceTitle?.(surfaceId) ?? title }))}
    value={open} onValueChange={surfaceId => { setPicked({ surfaceId, known: ids }); }} />;
}
