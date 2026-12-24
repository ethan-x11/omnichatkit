import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { basicCatalog } from "../../a2ui/catalog-basic/catalog";
import { CatalogRegistry, type CatalogDefinition } from "../../a2ui/catalog-registry";
import { A2UIMessageProcessor } from "../../a2ui/processor";
import { createOmniChatStore, type OmniChatStore, type OmniChatStoreConfig } from "../../core/store/create-store";
import type { StreamHandle } from "../../core/stream/lifecycle";
import type { TransportAdapter } from "../../core/transport";
import { OmniChatContext, type OmniChatRuntime } from "../../hooks/use-omni-chat";
import { createToolRuntime } from "../../hooks/tool-runtime";
import { ToolContext } from "../../hooks/use-tool-action";
import { OmniMotionProvider, type OmniMotionProviderProps } from "../../motion/provider";
import { ThemeScope, type ThemeScopeProps } from "../../ui/theme-scope";
import { withMiddleware, type OmniChatMiddleware } from "./middleware";
import { RenderTelemetry } from "./render-telemetry";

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

function createScope(store: OmniChatStore, registry: CatalogRegistry, transport: TransportAdapter, telemetry: OmniChatConfig["telemetry"]) {
  const tools = createToolRuntime(store);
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
      streaming: request.streaming,
      open: ({ signal }) => tools.send(adapter, messageId, request, signal, telemetry),
      onEvent(event) {
        if (event.type === "a2ui" && !processor.process(event.payload)) throw new Error("Invalid A2UI stream event");
        onEvent?.(event);
      },
    });
    return active;
  };

  let mounted = false;
  return {
    processor, startStream, tools,
    update(adapter: TransportAdapter, sink: OmniChatConfig["telemetry"]) { current = adapter; telemetry = sink; },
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
  const scope = useMemo(() => createScope(store, registry, transport, config.telemetry), [store, registry]);
  useLayoutEffect(() => { scope.update(transport, config.telemetry); }, [scope, transport, config.telemetry]);
  useLayoutEffect(() => scope.mount(), [scope]);
  const value = useMemo(() => ({
    store, registry, transport, processor: scope.processor, startStream: scope.startStream,
  }), [store, registry, transport, scope]);
  return <OmniChatContext value={value}><ToolContext value={scope.tools}>{children}</ToolContext></OmniChatContext>;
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
        <RenderTelemetry value={config.telemetry}>
          <CatalogRegistryProvider store={store} config={config}>{children}</CatalogRegistryProvider>
        </RenderTelemetry>
      </OmniMotionProvider>
    </ThemeScope>
  );
}
