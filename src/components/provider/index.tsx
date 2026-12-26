import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { basicCatalog } from "../../a2ui/catalog-basic/catalog";
import { ClassNamesContext, type A2UIClassNames } from "../../a2ui/catalog-basic/class-names";
import { CatalogRegistry, type CatalogDefinition } from "../../a2ui/catalog-registry";
import type { UrlPolicy } from "../../a2ui/functions/navigation";
import { createOmniChatStore, type OmniChatStore, type OmniChatStoreConfig } from "../../core/store/create-store";
import type { StreamHandle } from "../../core/stream/lifecycle";
import type { A2UIAgentToRendererMessage, TransportAdapter } from "../../core/transport";
import { OmniChatContext, type OmniChatRuntime } from "../../hooks/use-omni-chat";
import { createToolRuntime } from "../../hooks/tool-runtime";
import { ToolContext } from "../../hooks/use-tool-action";
import { OmniMotionProvider, type OmniMotionProviderProps } from "../../motion/provider";
import { ThemeScope, type ThemeScopeProps } from "../../ui/theme-scope";
import type { RootStyleProps } from "../customization";
import { createAgentChannel } from "./agent-channel";
import { trackFrameDrops } from "./frame-drops";
import { withMiddleware, withPersistence, type OmniChatMiddleware } from "./middleware";
import { RenderTelemetry } from "./render-telemetry";
import { Saving, useSessionSource, type SessionStorageOption } from "./saving";
import { SessionScope } from "./session-scope";
import type { SessionTitleGenerator } from "./session-title";
import { SurfaceKeeperContext } from "./surfaces";

export type { OmniChatMiddleware, PersistInput } from "./middleware";

export interface OmniChatConfig extends Partial<OmniChatStoreConfig>, Pick<ThemeScopeProps, "theme" | "seed"> {
  transport: TransportAdapter;
  motionPreset?: OmniMotionProviderProps["preset"];
  a2uiCatalogs?: readonly CatalogDefinition[];
  /** Extra classes per Basic Catalog component, e.g. { Card: "ticket", TextField: { input: "tall" } }. */
  a2uiClassNames?: A2UIClassNames;
  middleware?: readonly OmniChatMiddleware[];
  /** Return false to block a link or media address in a surface. Unsafe addresses are always blocked. */
  urlPolicy?: UrlPolicy;
  /** Saves each turn of ChatManager and fills SessionManager. Disabled by default. */
  sessionStorage?: SessionStorageOption;
  /** Names a saved chat after its first reply. True asks the agent in an extra request; a function supplies the title. */
  generateTitle?: boolean | SessionTitleGenerator;
}

export interface OmniChatProviderProps extends RootStyleProps {
  config: OmniChatConfig;
  /** Caller-owned stores retain their sessions and subscriptions on unmount. */
  store?: OmniChatStore;
  children?: ReactNode;
}

function createScope(store: OmniChatStore, registry: CatalogRegistry, transport: TransportAdapter, config: OmniChatConfig) {
  const tools = createToolRuntime(store);
  let current = transport;
  let { telemetry, middleware } = config;
  let active: StreamHandle | undefined;
  const channel = createAgentChannel(store, registry, () => current, {
    startSpan: name => telemetry?.startSpan(name),
    recordMetric: (name, value) => telemetry?.recordMetric(name, value),
  });
  const { processor, surfaces } = channel;
  const startStream: OmniChatRuntime["startStream"] = (messageId, request, onEvent) => {
    const adapter = current;
    const endFrames = telemetry && trackFrameDrops(telemetry);
    active = store.startStream({
      messageId,
      streaming: request.streaming,
      open: ({ signal }) => tools.send(adapter, messageId, request, signal, telemetry),
      onEvent(event) {
        if (event.type === "a2ui") {
          channel.claim(event.payload as A2UIAgentToRendererMessage, request.threadId);
          if (!processor.process(event.payload)) throw new Error("Invalid A2UI stream event");
        }
        onEvent?.(event);
      },
    });
    if (endFrames) void active.done.then(endFrames);
    return active;
  };
  const wrapStorage: OmniChatRuntime["wrapStorage"] = storage => withPersistence(storage, () => middleware ?? []);

  let mounted = false;
  return {
    processor, surfaces, startStream, tools, wrapStorage,
    update(adapter: TransportAdapter, next: OmniChatConfig) { current = adapter; ({ telemetry, middleware } = next); },
    mount() {
      mounted = true;
      const disconnect = surfaces.connect();
      return () => {
        mounted = false;
        disconnect();
        active?.stop();
        // StrictMode immediately replays effects on the same scope. Dispose only on actual removal.
        queueMicrotask(() => { if (!mounted) channel.dispose(); });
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
  const scope = useMemo(() => createScope(store, registry, transport, config), [store, registry]);
  useLayoutEffect(() => { scope.update(transport, config); }, [scope, transport, config]);
  useLayoutEffect(() => scope.mount(), [scope]);
  const value = useMemo(() => ({
    store, registry, transport, processor: scope.processor, startStream: scope.startStream, wrapStorage: scope.wrapStorage,
    urlPolicy: config.urlPolicy,
  }), [store, registry, transport, scope, config.urlPolicy]);
  return <OmniChatContext value={value}><ToolContext value={scope.tools}>
    <SurfaceKeeperContext value={scope.surfaces}>{children}</SurfaceKeeperContext>
  </ToolContext></OmniChatContext>;
}

/** Store settings initialize once. Use a new React key to start a fresh chat instance. */
export function OmniChatProvider({ config, store, className, style, children }: OmniChatProviderProps) {
  const generated = useId();
  const owned = useRef<OmniChatStore | null>(null);
  const source = useSessionSource(config.sessionStorage);
  if (!store) {
    owned.current ??= createOmniChatStore({ ...config, instanceId: config.instanceId ?? generated,
      ...(source && !config.rehydrate && { rehydrate: id => source.get(id) }) });
    store = owned.current;
  }
  const { instanceId } = store.getState();
  return (
    <ThemeScope theme={config.theme ?? "light"} className={className} {...(style && { style })}
      {...(config.seed && { seed: config.seed })}>
      <OmniMotionProvider instanceId={instanceId} preset={config.motionPreset ?? "fluid"}>
        <RenderTelemetry value={config.telemetry}>
          <ClassNamesContext value={config.a2uiClassNames ?? {}}>
            <CatalogRegistryProvider store={store} config={config}>
              <Saving source={source} generateTitle={config.generateTitle} telemetry={config.telemetry}>
                <SessionScope>{children}</SessionScope>
              </Saving>
            </CatalogRegistryProvider>
          </ClassNamesContext>
        </RenderTelemetry>
      </OmniMotionProvider>
    </ThemeScope>
  );
}
