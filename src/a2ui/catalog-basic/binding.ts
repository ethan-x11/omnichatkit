import { useCallback, useEffect, useEffectEvent, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { SurfaceDataModel } from "../data-model/surface";
import type { Kinds } from "../expressions/evaluate";
import type { A2UIMessageProcessor } from "../processor";
import type { Checkable, Dynamic } from "../validation";
import { absolute, type TemplateScope } from "./children";
import type { ContentProps } from "./content";

type Model = Pick<SurfaceDataModel, "read" | "subscribe" | "update">;

export interface ControlProps extends Checkable, ContentProps {
  processor: Pick<A2UIMessageProcessor, "bind" | "check" | "dispatchAction"> & {
    getSurface(surfaceId: string): { model: Model } | undefined;
  };
  surfaceId: string;
  template?: TemplateScope;
}

type Value = Kinds[keyof Kinds];

export interface FieldProps<T extends Value> extends ControlProps {
  value: Dynamic<T>;
  label?: string;
}

type Result = { request: object; value?: unknown; error?: string | undefined };

export function useControl(props: ControlProps, kind?: keyof Kinds, value?: Dynamic<Value>) {
  const { processor, surfaceId, template, "@checks": checks } = props;
  const surface = processor.getSurface(surfaceId);
  if (!surface) throw new Error("Unknown control surface");
  const { model } = surface;
  const expression = typeof value === "object" && !Array.isArray(value) ? value : undefined;
  const path = expression && "@path" in expression ? absolute(expression["@path"], template) : undefined;
  const call = expression && "@call" in expression ? expression : undefined;
  const needsEvaluation = Boolean(call || checks?.length);
  // A check or function may reference other fields. Plain bindings only observe their own subtree.
  const watch = needsEvaluation ? "/" : path;
  const subscribe = useCallback((notify: () => void) =>
    watch ? model.subscribe(watch, notify) : () => undefined, [model, watch]);
  const read = () => watch && model.read(watch);
  const snapshot = useSyncExternalStore(subscribe, read, read);
  const errorId = useId();

  // Match completions to the exact snapshot, including when the surface ID is reused.
  const signature = JSON.stringify([surfaceId, template, kind, checks, value]);
  const request = useMemo(() => ({}), [processor, model, signature, snapshot]);
  const [result, setResult] = useState<Result>();
  const [edit, setEdit] = useState<{ signature: string; model: Model; value: Value }>();
  const [writeError, setWriteError] = useState<string>();
  const evaluate = useEffectEvent(async (current: () => boolean) => {
    const options = template && { template };
    const computed = call && kind ? await processor.bind(surfaceId, kind, call, options) : undefined;
    for (const rule of checks ?? []) {
      if (!current()) break;
      const check = await processor.check(surfaceId, rule, options);
      if (!check.valid) {
        return { value: computed, error: check.message || rule.message || "Validation failed" };
      }
    }
    return { value: computed };
  });

  useEffect(() => {
    if (!needsEvaluation) return;
    let current = true;
    void evaluate(() => current).then(
      data => { if (current) setResult({ request, ...data }); },
      () => { if (current) setResult({ request, error: "Could not evaluate control" }); },
    );
    return () => { current = false; };
  }, [needsEvaluation, request]);

  function write(next: Value) {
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
  const local = edit?.model === model && edit.signature === signature ? edit.value : value;
  return {
    value: path ? model.read(path) : call ? settled?.value : local,
    pending: needsEvaluation && !settled, error, errorId, write,
    input: {
      disabled: Boolean(call),
      "aria-label": props["@accessibility"]?.label,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error ? errorId : undefined,
    },
  };
}
