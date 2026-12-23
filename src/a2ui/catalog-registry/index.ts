import { basicCatalogId } from "../functions/basic";
import type { RendererFunction } from "../processor/functions";
import { frozenCopy } from "../processor/snapshot";
import {
  validateAgentCapabilities, validateBasicCatalog, validateRendererCapabilities,
  type AgentCapabilities, type Catalog, type Component, type RendererCapabilities,
} from "../validation";

export type A2UIComponentRenderer = (component: Readonly<Component>) => unknown;
export type A2UIFunctionDefinition = RendererFunction;

export interface CatalogDefinition {
  readonly catalogId: string;
  readonly schema: Record<string, unknown>;
  readonly components: Readonly<Record<string, A2UIComponentRenderer>>;
  readonly functions?: Readonly<Record<string, A2UIFunctionDefinition>>;
}

export interface CapabilityOptions {
  agentCapabilities?: AgentCapabilities;
  includeInlineCatalogs?: boolean;
}

function own<T>(table: Readonly<Record<string, T>> | undefined, name: string) {
  return table && Object.hasOwn(table, name) ? table[name] : undefined;
}

/** Validate only against vendored schemas. A catalog URI is an identifier, never a fetch target. */
export function defineCatalog(def: CatalogDefinition): CatalogDefinition & { readonly schema: Catalog } {
  const { catalogId, components } = def;
  const schema = { protocolVersion: "1.0", catalogId, ...def.schema };
  const caps = { "1.0": { supportedCatalogIds: [], inlineCatalogs: [schema] } };
  if (typeof catalogId !== "string" || /\s/u.test(catalogId) || !URL.canParse(catalogId)
    || schema.catalogId !== catalogId || schema.protocolVersion !== "1.0" || !validateRendererCapabilities(caps)
    || (catalogId === basicCatalogId && !validateBasicCatalog(schema))) throw new TypeError("Invalid catalog");
  const copy: Catalog = frozenCopy(schema);
  for (const [name, render] of Object.entries(components)) {
    if (!own(copy.components, name) || typeof render !== "function") throw new TypeError("Invalid catalog component");
  }
  const functions = Object.fromEntries(Object.entries(def.functions ?? {}).map(([name, fn]) => {
    const entry = own(copy.functions, name);
    const allowedCallers = (entry?.allowedCallers ?? "rendererOnly") as NonNullable<RendererFunction["allowedCallers"]>;
    if (!entry || typeof fn.execute !== "function" || (fn.allowedCallers && fn.allowedCallers !== allowedCallers)) {
      throw new TypeError("Invalid catalog function");
    }
    return [name, Object.freeze({ execute: fn.execute, allowedCallers })];
  }));
  return Object.freeze({ catalogId, schema: copy, components: Object.freeze({ ...components }), functions: Object.freeze(functions) });
}

export class CatalogRegistry {
  readonly #catalogs = new Map<string, ReturnType<typeof defineCatalog>>();
  readonly #subscriptions = new Set<{ catalogId: string; notify: () => void }>();

  constructor(catalogs: readonly CatalogDefinition[] = []) {
    for (const catalog of catalogs) this.register(catalog);
  }

  register(def: CatalogDefinition) {
    if (this.#catalogs.has(def.catalogId)) throw new TypeError("Duplicate catalog");
    const catalog = defineCatalog(def);
    this.#catalogs.set(catalog.catalogId, catalog);
    const errors: unknown[] = [];
    for (const sub of [...this.#subscriptions]) {
      if (sub.catalogId !== catalog.catalogId) continue;
      try {
        sub.notify();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Catalog listener failed");
  }

  subscribe(catalogId: string, notify: () => void) {
    const subscription = { catalogId, notify };
    this.#subscriptions.add(subscription);
    return () => { this.#subscriptions.delete(subscription); };
  }

  get(catalogId: string) {
    return this.#catalogs.get(catalogId);
  }

  resolveComponent(catalogId: string, name: string) {
    return own(this.get(catalogId)?.components, name);
  }

  resolveFunction(catalogId: string, name: string) {
    return own(this.get(catalogId)?.functions, name);
  }

  getRendererCapabilities({ agentCapabilities, includeInlineCatalogs }: CapabilityOptions = {}): RendererCapabilities {
    if (agentCapabilities !== undefined && !validateAgentCapabilities(agentCapabilities)) throw new TypeError("Invalid agent capabilities");
    const supportedCatalogIds = [...new Set([basicCatalogId, ...this.#catalogs.keys()])];
    const inline = includeInlineCatalogs === true || agentCapabilities?.["1.0"].acceptsInlineCatalogs === true;
    return { "1.0": {
      supportedCatalogIds,
      ...(inline && { inlineCatalogs: Array.from(this.#catalogs.values(), catalog => structuredClone(catalog.schema)) }),
    } };
  }
}
