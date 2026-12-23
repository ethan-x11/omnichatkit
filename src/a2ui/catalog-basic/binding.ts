import { useCallback, useEffect, useEffectEvent, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { SurfaceDataModel } from "../data-model/surface";
import { coerceDynamicBoolean } from "../expressions/coercion";
import type { Kinds } from "../expressions/evaluate";
import type { A2UIMessageProcessor } from "../processor";
import type { AccessibilityAttributes, Checkable, Dynamic, FunctionCall } from "../validation";

export interface TemplateScope {
  path: string;
  index: number;
}

export function absolute(path: string, parent?: TemplateScope) {
  if (path.startsWith("/")) return path;
  if (!parent) throw new TypeError("Relative child path requires a list template");
  return (parent.path === "/" ? "" : parent.path) + "/" + String(parent.index) + (path ? "/" + path : "");
}

type Model = Pick<SurfaceDataModel, "read" | "subscribe" | "update">;

type Processor = Pick<A2UIMessageProcessor, "bind" | "check" | "dispatchAction"> & {
  getSurface(surfaceId: string): { model: Model } | undefined;
};

export interface ContentProps extends Checkable {
  "@accessibility"?: AccessibilityAttributes;
  processor?: Processor;
  surfaceId?: string;
  template?: TemplateScope;
}

export interface ControlProps extends ContentProps {
  processor: Processor;
  surfaceId: string;
}

type Value = Kinds[keyof Kinds];

function isCall(value: Dynamic<Value> | undefined): value is FunctionCall {
  return typeof value === "object" && "@call" in value;
}

export interface FieldProps<T extends Value> extends ControlProps {
  value: Dynamic<T>;
  label?: string;
}

type Result = {
  request: object;
  binding: object;
  value?: unknown;
  label?: string | null | undefined;
  hidden?: boolean | null | undefined;
  description?: string | null | undefined;
  error?: string | undefined;
};

export function useControl(props: ContentProps, kind?: keyof Kinds, value?: Dynamic<Value>) {
  const { processor, surfaceId, template, "@checks": checks, "@accessibility": access } = props;
  const { label, hidden, description } = access ?? {};
  const model = processor && surfaceId !== undefined ? processor.getSurface(surfaceId)?.model : undefined;
  const expression = typeof value === "object" && !Array.isArray(value) ? value : undefined;
  const path = expression && "@path" in expression ? absolute(expression["@path"], template) : undefined;
  const call = expression && "@call" in expression ? expression : undefined;
  const needsEvaluation = Boolean(call || checks?.length || isCall(label) || isCall(description) || isCall(hidden));
  const dynamic = needsEvaluation || typeof label === "object" || typeof description === "object" || typeof hidden === "object";
  if (!model && (processor || surfaceId !== undefined || dynamic || kind)) throw new Error("Unknown control surface");
  // A check or function may reference other fields. Plain bindings only observe their own subtree.
  const watch = dynamic ? "/" : path;
  const subscribe = useCallback((notify: () => void) =>
    watch && model ? model.subscribe(watch, notify) : () => undefined, [model, watch]);
  const read = () => watch && model?.read(watch);
  const snapshot = useSyncExternalStore(subscribe, read, read);
  const errorId = useId();

  // Match completions to the exact snapshot, including when the surface ID is reused.
  const signature = JSON.stringify([surfaceId, template, kind, value]);
  const rules = JSON.stringify([access, checks]);
  const binding = useMemo(() => ({}), [processor, model, signature, rules]);
  const request = useMemo(() => ({}), [binding, snapshot]);
  const [result, setResult] = useState<Result>();
  const [edit, setEdit] = useState<{ signature: string; model: Model; value: Value }>();
  const [writeError, setWriteError] = useState<string>();
  const evaluate = useEffectEvent(async (current: () => boolean) => {
    if (!processor || surfaceId === undefined) throw new Error("Missing binding context");
    const options = template && { template };
    const data = {
      label: isCall(label) ? await processor.bind(surfaceId, "string", label, options) : undefined,
      hidden: isCall(hidden) ? await processor.bind(surfaceId, "boolean", hidden, options) : undefined,
      description: isCall(description) ? await processor.bind(surfaceId, "string", description, options) : undefined,
      value: call && kind ? await processor.bind(surfaceId, kind, call, options) : undefined,
    };
    for (const rule of checks ?? []) {
      if (!current()) break;
      const check = await processor.check(surfaceId, rule, options);
      if (!check.valid) {
        return { ...data, error: check.message || rule.message || "Validation failed" };
      }
    }
    return data;
  });

  useEffect(() => {
    if (!needsEvaluation) return;
    let current = true;
    void evaluate(() => current).then(
      data => { if (current) setResult({ binding, request, ...data }); },
      () => { if (current) setResult({ binding, request, error: "Could not evaluate control" }); },
    );
    return () => { current = false; };
  }, [needsEvaluation, request, binding]);

  function write(next: Value) {
    if (!model) throw new Error("Missing binding context");
    try {
      if (path) model.update({ path, value: next });
      else setEdit({ signature, model, value: next });
      setWriteError(undefined);
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
      setWriteError("Could not save this value");
    }
  }

  const settled = result?.request === request ? result : undefined;
  const error = writeError ?? settled?.error;
  const local = edit && edit.model === model && edit.signature === signature ? edit.value : value;
  // Read paths during SSR. Keep computed names and visibility stable while a newer check runs.
  const previous = result?.binding === binding ? result : undefined;
  function accessibleText(source: Dynamic<string> | undefined, computed: string | null | undefined) {
    if (typeof source !== "object") return source;
    if (isCall(source)) return computed ?? undefined;
    const text = model?.read(absolute(source["@path"], template));
    return text == null ? undefined : typeof text === "string" ? text : JSON.stringify(text);
  }
  const isHidden = typeof hidden !== "object" ? hidden : isCall(hidden) ? previous?.hidden ?? true
    : coerceDynamicBoolean(model?.read(absolute(hidden["@path"], template)));
  const aria = {
    "aria-label": accessibleText(label, previous?.label),
    "aria-live": access?.live,
    "aria-hidden": isHidden,
    "aria-description": accessibleText(description, previous?.description),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
    inert: isHidden || undefined,
  };
  return {
    value: path ? model?.read(path) : call ? settled?.value : local,
    pending: needsEvaluation && !settled, error, errorId, write,
    aria, input: { ...aria, disabled: Boolean(call) },
  };
}
