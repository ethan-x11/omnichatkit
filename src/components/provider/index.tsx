import { createContext, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { basicCatalog } from "../../a2ui/catalog-basic/catalog";
import { CatalogRegistry, type CatalogDefinition } from "../../a2ui/catalog-registry";
import { A2UIMessageProcessor } from "../../a2ui/processor";
import { createOmniChatStore, type OmniChatStore, type OmniChatStoreConfig } from "../../core/store/create-store";
import type { StreamHandle, StreamOptions } from "../../core/stream/lifecycle";
import type { TransportAdapter, TransportSendRequest } from "../../core/transport";
import { OmniMotionProvider, type OmniMotionProviderProps } from "../../motion/provider";
import { ThemeScope, type ThemeScopeProps } from "../../ui/theme-scope";
import { withMiddleware, type OmniChatMiddleware } from "./middleware";

export type { OmniChatMiddleware } from "./middleware";

export interface OmniChatConfig extends Partial<OmniChatStoreConfig>, Pick<ThemeScopeProps, "theme" | "seed"> {
  transport: TransportAdapter;
  motionPreset?: OmniMotionProviderProps["preset"];
  a2uiCatalogs?: readonly CatalogDefinition[];
  middleware?: readonly OmniChatMiddleware[];
}

export interface OmniChatProviderProps {
  config: OmniChatConfig;
  /** Caller-owned stores retain their sessions and subscriptions on unmount. */
  store?: OmniChatStore;
  children?: ReactNode;
}

export interface OmniChatRuntime {
  readonly store: OmniChatStore;
  readonly registry: CatalogRegistry;
  readonly processor: A2UIMessageProcessor;
  readonly transport: TransportAdapter;
  /** Stream into an existing assistant message using the store's own router and cancellation signal. */
  startStream(messageId: string, request: Omit<TransportSendRequest, "signal">, onEvent?: StreamOptions["onEvent"]): StreamHandle;
}

export const OmniChatContext = createContext<OmniChatRuntime | null>(null);

function createScope(store: OmniChatStore, registry: CatalogRegistry, transport: TransportAdapter) {
  let current = transport;
  let active: StreamHandle | undefined;
  const processor = new A2UIMessageProcessor({ registry, transport: {
    sendProtocolEnvelope(message, metadata, signal) {
      if (!current.sendProtocolEnvelope) throw new Error("Transport does not support A2UI actions");
      return current.sendProtocolEnvelope(message, metadata, signal);
    },
  } });
  const startStream: OmniChatRuntime["startStream"] = (messageId, request, onEvent) => {
    const adapter = current;
    active = store.startStream({
      messageId,
      open: ({ signal }) => adapter.send({ ...request, signal }),
      onEvent(event) {
        if (event.type === "a2ui" && !processor.process(event.payload)) throw new Error("Invalid A2UI stream event");
        onEvent?.(event);
      },
    });
    return active;
  };

  let mounted = false;
  return {
    processor, startStream,
    update(adapter: TransportAdapter) { current = adapter; },
    mount() {
      mounted = true;
      return () => {
        mounted = false;
        active?.stop();
        // StrictMode immediately replays effects on the same scope. Dispose only on actual removal.
        queueMicrotask(() => { if (!mounted) processor.dispose(); });
      };
    },
  };
}

function CatalogRegistryProvider({ store, config, children }: Required<Pick<OmniChatProviderProps, "store">> & OmniChatProviderProps) {
  const definitions = config.a2uiCatalogs ?? [];
  const [catalogs, setCatalogs] = useState(definitions);
  if (definitions.length !== catalogs.length || definitions.some((def, index) => def !== catalogs[index])) {
    setCatalogs(definitions);
  }
  const registry = useMemo(() => new CatalogRegistry([basicCatalog, ...catalogs]), [catalogs]);
  const transport = useMemo(() => withMiddleware(config.transport, config.middleware ?? []), [config.transport, config.middleware]);
  const scope = useMemo(() => createScope(store, registry, transport), [store, registry]);
  useLayoutEffect(() => { scope.update(transport); }, [scope, transport]);
  useLayoutEffect(() => scope.mount(), [scope]);
  const value = useMemo(() => ({
    store, registry, transport, processor: scope.processor, startStream: scope.startStream,
  }), [store, registry, transport, scope]);
  return <OmniChatContext value={value}>{children}</OmniChatContext>;
}

/** Store settings initialize once. Use a new React key to start a fresh chat instance. */
export function OmniChatProvider({ config, store, children }: OmniChatProviderProps) {
  const generated = useId();
  const owned = useRef<OmniChatStore | null>(null);
  if (!store) {
    owned.current ??= createOmniChatStore({ ...config, instanceId: config.instanceId ?? generated });
    store = owned.current;
  }
  const { instanceId } = store.getState();
  return (
    <ThemeScope theme={config.theme ?? "light"} {...(config.seed && { seed: config.seed })}>
      <OmniMotionProvider instanceId={instanceId} preset={config.motionPreset ?? "fluid"}>
        <CatalogRegistryProvider store={store} config={config}>{children}</CatalogRegistryProvider>
      </OmniMotionProvider>
    </ThemeScope>
  );
}
