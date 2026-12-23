import { validateBasicComponent, type Component } from "../validation";
import { frozenCopy } from "./snapshot";
import { basicCatalogId } from "../functions/basic";
import type { CatalogRegistry } from "../catalog-registry";

interface Node {
  component: Component;
  links: string[];
}

function links({ child, children, trigger, content, tabs }: Component) {
  const ids = [child, trigger, content];
  if (Array.isArray(children)) {
    for (const id of children) ids.push(id);
  } else if (children && typeof children === "object") ids.push(children.componentId);
  if (Array.isArray(tabs)) {
    for (const tab of tabs) {
      if (tab && typeof tab === "object" && !Array.isArray(tab)) ids.push(tab.child);
    }
  }
  return ids.filter((id): id is string => typeof id === "string");
}

export class SurfaceError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

/** Iterative DFS includes disconnected fragments and permits shared descendants. */
function inspect(nodes: Map<string, Node>) {
  const missing = new Set<string>();
  if (!nodes.has("root")) missing.add("root");
  const done = new Set<string>();
  const active = new Set<string>();
  const stack: { id: string; links: Iterator<string> }[] = [];

  function visit(id: string) {
    if (active.has(id)) throw new SurfaceError("CYCLIC_REFERENCE", "Component cycle");
    if (done.has(id)) return;
    const node = nodes.get(id);
    if (!node) {
      missing.add(id);
      return;
    }
    active.add(id);
    stack.push({ id, links: node.links.values() });
  }

  for (const id of nodes.keys()) {
    visit(id);
    for (let current = stack.at(-1); current; current = stack.at(-1)) {
      const next = current.links.next();
      if (!next.done) visit(next.value);
      else {
        stack.pop();
        active.delete(current.id);
        done.add(current.id);
      }
    }
  }
  return missing;
}

export function reconcile(
  previous: ReadonlyMap<string, Node> | undefined, components: Component[], catalogId: string, limit: number,
  registry?: CatalogRegistry,
) {
  if (registry && catalogId !== basicCatalogId && !registry.get(catalogId)) {
    throw new SurfaceError("UNKNOWN_CATALOG", "Unknown surface catalog");
  }
  const nodes = new Map(previous);
  const changed = new Set<string>();
  for (const component of components) {
    const { id } = component;
    if (changed.has(id)) throw new SurfaceError("DUPLICATE_COMPONENT", "Repeated component ID");
    if (nodes.size === limit && !nodes.has(id)) throw new SurfaceError("COMPONENT_LIMIT", "Component limit exceeded");
    const owner = component["@catalogId"] ?? catalogId;
    if (owner === basicCatalogId ? !validateBasicComponent(component) : registry && !registry.resolveComponent(owner, component.component)) {
      throw new SurfaceError("INVALID_COMPONENT", "Invalid catalog component");
    }
    const copy = frozenCopy(component);
    nodes.set(id, { component: copy, links: links(copy) });
    changed.add(id);
  }
  return { nodes, changed, missing: inspect(nodes) };
}
