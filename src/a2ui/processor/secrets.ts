import type { Component } from "../validation";

interface Node {
  component: Component;
  links: string[];
}

const obscured = ({ component, variant }: Component) => component === "TextField" && variant === "obscured";

/** Data paths of password fields. A field in a list has one path per item. */
export function secretPaths(nodes: ReadonlyMap<string, Node>, read: (path: string) => unknown): Set<string> {
  const paths = new Set<string>();
  if (![...nodes.values()].some(({ component }) => obscured(component))) return paths;
  const seen = new Set<string>();

  function visit(id: string, scope?: string) {
    const key = JSON.stringify([id, scope]);
    const node = nodes.get(id);
    if (!node || seen.has(key)) return;
    seen.add(key);
    const absolute = (path: string) => path.startsWith("/") ? path :
      scope === undefined ? undefined : scope + (path && "/" + path);
    const { value, children } = node.component;
    if (obscured(node.component) && value && typeof value === "object" && "@path" in value) {
      const path = absolute(value["@path"] as string);
      if (path) paths.add(path);
    }
    const list = children && typeof children === "object" && !Array.isArray(children)
      ? children as { componentId: string; path: string } : undefined;
    for (const link of node.links) if (link !== list?.componentId) visit(link, scope);
    const path = list && absolute(list.path);
    const items = path && read(path);
    if (Array.isArray(items)) items.forEach((_, index) => {
      visit(list?.componentId ?? "", (path === "/" ? "" : path ?? "") + "/" + String(index));
    });
  }

  // Custom containers can hold children that the graph does not link, so start from every component.
  for (const id of nodes.keys()) visit(id);
  return paths;
}
