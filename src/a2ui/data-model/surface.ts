import type { A2UIValue } from "../validation/types";
import { readDataModel, updateDataModel, type DataModel, type DataModelLimits } from "./pointer";

type SnapshotValue = null | boolean | number | string | readonly SnapshotValue[] | SurfaceSnapshot;
export type SurfaceSnapshot = { readonly [key: string]: SnapshotValue };
type Subscription = { prefix: string; listener: () => void };

// Detach caller-owned JSON, reusing unchanged branches from the previous frozen snapshot.
function snapshot(value: A2UIValue, previous?: A2UIValue): A2UIValue {
  if (value === previous || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    const items = value.map((item, index) => snapshot(item, Array.isArray(previous) ? previous[index] : undefined));
    Object.freeze(items);
    return items;
  }
  const old = previous && typeof previous === "object" && !Array.isArray(previous) ? previous : undefined;
  const copy: DataModel = {};
  for (const [key, item] of Object.entries(value)) copy[key] = snapshot(item, old?.[key]);
  return Object.freeze(copy);
}

// Keep the boundary slash on validated, encoded pointers so /a, /ab and /a~1b stay distinct.
function prefix(path: string) {
  return path === "/" ? "/" : path + "/";
}

/** One isolated model per surface. Dispose it when the surface or session ends. */
export class SurfaceDataModel {
  #model: DataModel;
  readonly #limits: DataModelLimits;
  readonly #subscriptions = new Set<Subscription>();
  #disposed = false;

  constructor(initial: DataModel = {}, limits: DataModelLimits = {}) {
    this.#limits = { ...limits };
    this.#model = snapshot(updateDataModel({}, { value: initial }, this.#limits)) as DataModel;
  }

  getSnapshot(): SurfaceSnapshot {
    return this.#model;
  }

  read(path = "/"): SnapshotValue | undefined {
    return readDataModel(this.#model, path, this.#limits);
  }

  /** Listen synchronously to writes at this pointer or its ancestors or descendants. */
  subscribe(path: string, listener: () => void): () => void {
    this.#assertActive();
    this.read(path);
    const subscription = { prefix: prefix(path), listener };
    this.#subscriptions.add(subscription);
    return () => { this.#subscriptions.delete(subscription); };
  }

  /** Commit before notifying. Subscriber failures are reported together after delivery. */
  update(update: { path?: string; value: A2UIValue }): void {
    this.#assertActive();
    const next = updateDataModel(this.#model, update, this.#limits);
    if (next === this.#model) return;
    this.#model = snapshot(next, this.#model) as DataModel;
    const changed = prefix(update.path ?? "/");
    const errors: unknown[] = [];
    for (const subscription of [...this.#subscriptions]) {
      const bound = subscription.prefix;
      if (!changed.startsWith(bound) && !bound.startsWith(changed)) continue;
      if (!this.#subscriptions.has(subscription)) continue;
      try {
        subscription.listener();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Surface data model listener failed");
  }

  dispose(): void {
    this.#subscriptions.clear();
    this.#model = Object.freeze({});
    this.#disposed = true;
  }

  #assertActive() {
    if (this.#disposed) throw new Error("Surface data model has been disposed");
  }
}
