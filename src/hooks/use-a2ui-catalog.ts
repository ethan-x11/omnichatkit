import { useCallback, useSyncExternalStore } from "react";
import type { CatalogRegistry } from "../a2ui/catalog-registry";
import { basicCatalogId } from "../a2ui/functions/basic";

/** Read a registered catalog, including definitions registered after mount. */
export function useA2UICatalog(registry: Pick<CatalogRegistry, "get" | "subscribe">, catalogId: string = basicCatalogId) {
  const subscribe = useCallback((notify: () => void) => registry.subscribe(catalogId, notify), [registry, catalogId]);
  const read = () => registry.get(catalogId);
  return useSyncExternalStore(subscribe, read, read);
}
