import { createContext, useContext } from "react";
import type { CatalogRegistry } from "../a2ui/catalog-registry";
import type { UrlPolicy } from "../a2ui/functions/navigation";
import type { A2UIMessageProcessor } from "../a2ui/processor";
import type { SessionStorageAdapter } from "../core/sessions/types";
import type { OmniChatStore } from "../core/store/create-store";
import type { StreamHandle, StreamOptions } from "../core/stream/lifecycle";
import type { TransportAdapter, TransportSendRequest } from "../core/transport";

export interface OmniChatRuntime {
  readonly store: OmniChatStore;
  readonly registry: CatalogRegistry;
  readonly processor: A2UIMessageProcessor;
  readonly transport: TransportAdapter;
  readonly urlPolicy?: UrlPolicy | undefined;
  /** Returns the same storage with the provider's onBeforePersist hooks applied to every write. */
  readonly wrapStorage: (storage: SessionStorageAdapter) => SessionStorageAdapter;
  /** Stream into an existing assistant message using the store's own router and cancellation signal. */
  startStream(messageId: string, request: Omit<TransportSendRequest, "signal">, onEvent?: StreamOptions["onEvent"]): StreamHandle;
}

export const OmniChatContext = createContext<OmniChatRuntime | null>(null);

/** Access the nearest provider's runtime without subscribing to every store change. */
export function useOmniChat(): OmniChatRuntime {
  const runtime = useContext(OmniChatContext);
  if (!runtime) throw new Error("Chat hooks must be used inside OmniChatProvider");
  return runtime;
}
