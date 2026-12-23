import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { SurfaceDataModel } from "../a2ui/data-model/surface";
import type { A2UIMessageProcessor } from "../a2ui/processor";

type Surface = { model: Pick<SurfaceDataModel, "getSnapshot" | "subscribe"> };
type Source<T extends Surface> = Pick<A2UIMessageProcessor, "subscribe"> & { getSurface(id: string): T | undefined };

/** Observe one graph and its immutable model snapshot. Absent or deleted surfaces return undefined. */
export function useA2UISurface<T extends Surface>(processor: Source<T>, surfaceId: string) {
  const subscribe = useCallback((notify: () => void) => processor.subscribe(surfaceId, notify), [processor, surfaceId]);
  const read = () => processor.getSurface(surfaceId);
  const surface = useSyncExternalStore(subscribe, read, read);
  const model = surface?.model;
  const subscribeModel = useCallback((notify: () => void) => {
    // A replacement can dispose the rendered model before React installs the subscription.
    if (!model || processor.getSurface(surfaceId)?.model !== model) return () => undefined;
    return model.subscribe("/", notify);
  }, [model, processor, surfaceId]);
  const snapshot = () => model?.getSnapshot();
  const dataModel = useSyncExternalStore(subscribeModel, snapshot, snapshot);
  return useMemo(() => surface && dataModel ? { surface, dataModel } : undefined, [surface, dataModel]);
}
