import { useMemo } from "react";
import { useChatStore } from "../../hooks/use-chat-store";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { useWorkspace, type CanvasSurface } from "./surface";

export function useThreadSurfaces(enabled: boolean): readonly CanvasSurface[] {
  const { processor } = useOmniChat();
  const ids = useChatStore(state => {
    if (!enabled || !state.activeSessionId) return [];
    const thread = state.threadIndex[state.activeSessionId] ?? [];
    return thread.flatMap(id => state.messagesById[id]?.parts.flatMap(part =>
      part.type === "a2ui-surface" ? [part.surfaceId] : []) ?? []);
  });
  const surfaces = useMemo(() => Array.from(new Set(ids), surfaceId => ({ surfaceId, title: surfaceId })), [ids]);
  const snapshots = useWorkspace(processor, surfaces);
  return useMemo(() => surfaces.filter((_, index) => snapshots[index]), [surfaces, snapshots]);
}

/** Surfaces of the open chat in the order they arrived, for your own A2UICanvas. Titles are the surface IDs. */
export function useA2UISurfaces(): readonly CanvasSurface[] {
  return useThreadSurfaces(true);
}
