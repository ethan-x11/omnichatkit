import { useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { absolute, type ControlProps, type TemplateScope } from "../../a2ui/catalog-basic/binding";
import { BasicCatalogContext } from "../../a2ui/catalog-basic/context";
import { basicCatalogId } from "../../a2ui/functions/basic";
import type { BasicNavigation } from "../../a2ui/functions/navigation";
import type { A2UIMessageProcessor, A2UISurface } from "../../a2ui/processor";
import type { A2UIValue, Component, DataBinding, FunctionCall } from "../../a2ui/validation";
import { OmniChatContext } from "../../hooks/use-omni-chat";
import { RenderTelemetry } from "../provider/render-telemetry";

type Surface = Pick<A2UISurface, "catalogId" | "getComponent">
  & NonNullable<ReturnType<ControlProps["processor"]["getSurface"]>>;
export type CanvasProcessor = Omit<ControlProps["processor"], "getSurface">
  & Pick<A2UIMessageProcessor, "subscribe" | "resolveComponent">
  & { getSurface(id: string): Surface | undefined };

export interface CanvasSurface {
  surfaceId: string;
  title: string;
}

/** One stable snapshot for the workspace, including deletions and late arrivals. */
export function useWorkspace(processor: CanvasProcessor, surfaces: readonly CanvasSurface[]) {
  // Compare the IDs, so that new titles or an inline array do not resubscribe every surface.
  const key = JSON.stringify(surfaces.map(item => item.surfaceId));
  const store = useMemo(() => {
    const ids = JSON.parse(key) as string[];
    if (new Set(ids).size !== ids.length) throw new TypeError("Duplicate canvas surface ID");
    let last: (Surface | undefined)[] | undefined;
    return {
      subscribe: (notify: () => void) => {
        const off = ids.map(id => processor.subscribe(id, notify));
        return () => { for (const unsubscribe of off) unsubscribe(); };
      },
      read: () => {
        const current = ids.map(id => processor.getSurface(id));
        if (!last || current.some((surface, index) => last?.[index] !== surface)) last = current;
        return last;
      },
    };
  }, [processor, key]);
  return useSyncExternalStore(store.subscribe, store.read, store.read);
}

type ViewProps = { processor: CanvasProcessor; surfaceId: string; surface: Surface; template?: TemplateScope };
type Renderer = NonNullable<ReturnType<CanvasProcessor["resolveComponent"]>>;

// Resolve only presentation strings. Controls own their values, checks and actions.
const fields = new Map<string, string[]>([
  ["Text", ["text"]], ["Image", ["url", "description"]], ["AudioPlayer", ["url", "description"]],
  ["Icon", ["name"]], ["Video", ["url", "posterUrl"]], ["TextField", ["label", "placeholder"]],
  ["CheckBox", ["label"]], ["ChoicePicker", ["label"]], ["Slider", ["label"]],
  ["DateTimeInput", ["label", "min", "max"]],
]);
function expression(value: A2UIValue | undefined): value is DataBinding | FunctionCall {
  return !!value && typeof value === "object" && ("@path" in value || "@call" in value);
}

function presentation(item: Readonly<Component>, resolve: (input: DataBinding | FunctionCall) => string) {
  let result: Component | undefined;
  for (const key of fields.get(item.component) ?? []) {
    const value = item[key];
    if (expression(value)) {
      result ??= { ...item };
      result[key] = resolve(value);
    }
  }
  if (item.component === "Tabs" || item.component === "ChoicePicker") {
    const [key, field] = item.component === "Tabs" ? ["tabs", "title"] as const : ["options", "label"] as const;
    const items = item[key];
    if (Array.isArray(items)) items.forEach((entry, index) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
      const value = entry[field];
      if (!expression(value)) return;
      result ??= { ...item };
      if (result[key] === items) result[key] = items.slice();
      const entries = result[key];
      if (Array.isArray(entries)) entries[index] = { ...entry, [field]: resolve(value) };
    });
  }
  return result;
}

function BoundView({ processor, surface, surfaceId, template, item, renderer }:
  ViewProps & { item: Readonly<Component>; renderer: Renderer }) {
  const { model } = surface;
  const subscribe = useCallback((notify: () => void) => model.subscribe("/", notify), [model]);
  const read = () => model.read("/");
  const snapshot = useSyncExternalStore(subscribe, read, read);
  const binding = useMemo(() => ({ processor, surfaceId, item, template }), [processor, surfaceId, item, template]);
  const [result, setResult] = useState<{ binding: typeof binding; values: (string | null)[] }>();
  useEffect(() => {
    const calls: Promise<string | null>[] = [];
    presentation(binding.item, input => {
      if ("@call" in input) calls.push(binding.processor.bind(binding.surfaceId, "string", input,
        binding.template && { template: binding.template }));
      return "";
    });
    if (!calls.length) return;
    let current = true;
    void Promise.all(calls).then(values => { if (current) setResult({ binding, values }); });
    return () => { current = false; };
  }, [binding, snapshot]);

  let index = 0;
  const resolved = presentation(item, input => {
    if ("@call" in input) return result?.binding === binding ? result.values[index++] ?? "" : "";
    const value = model.read(absolute(input["@path"], template));
    return value == null ? "" : typeof value === "string" ? value : JSON.stringify(value);
  });
  return renderer(resolved ?? item) as ReactNode;
}

export function SurfaceView(props: ViewProps) {
  const { surface, processor, surfaceId } = props;
  const runtime = useContext(OmniChatContext);
  const telemetry = useContext(RenderTelemetry);
  // Catalog buttons need these to run openUrl. The browser confirms that a recent user action allows it.
  const sessionId = runtime?.store.getState().activeSessionId ?? "";
  const allows = (url: string) => !runtime?.urlPolicy || (runtime.urlPolicy(url, { sessionId }) as unknown) === true;
  const navigation: BasicNavigation = {
    sessionId,
    isActive: () => navigator.userActivation.isActive,
    open: (url, target, features) => {
      if (!allows(url)) throw new Error("Navigation blocked");
      window.open(url, target, features);
    },
    ...(telemetry && { telemetry }),
  };
  function render(id: string, template?: TemplateScope): ReactNode {
    const item = surface.getComponent(id);
    if (!item) return null;
    const renderer = processor.resolveComponent(surfaceId, id);
    if (!renderer) throw new Error("Canvas requires a registered catalog renderer for " + item.component);
    const dynamic = (item["@catalogId"] ?? surface.catalogId) === basicCatalogId && presentation(item, () => "");
    const scope = template ? { template } : {};
    return dynamic ? <BoundView {...props} {...scope} item={item} renderer={renderer} /> : renderer(item) as ReactNode;
  }
  function inScope(id: string, template?: TemplateScope): ReactNode {
    function renderChild(child: string, scope = template): ReactNode {
      return scope === template ? render(child, scope) : inScope(child, scope);
    }
    const context = { ...props, navigation, urlPolicy: allows, renderChild, ...(template && { template }) };
    return <BasicCatalogContext value={context}>{render(id, template)}</BasicCatalogContext>;
  }
  return inScope("root");
}
