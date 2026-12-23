import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import type { ChildList, Component } from "../validation";
import type { ContentProps } from "./content";

export interface TemplateScope {
  path: string;
  index: number;
}

export interface LayoutProps extends ContentProps {
  /** Resolve a component reference in the current surface, carrying the nearest list scope. */
  renderChild: (id: string, template?: TemplateScope) => ReactNode;
  /** Structural across separately bundled server and client declaration files. */
  surface?: {
    model: {
      read(path: string): unknown;
      subscribe(path: string, listener: () => void): () => void;
    };
    getComponent(id: string): Readonly<Component> | undefined;
  };
  template?: TemplateScope;
}

export interface ChildrenProps extends LayoutProps {
  children: ChildList;
  align?: "start" | "center" | "end" | "stretch";
}

export function absolute(path: string, parent?: TemplateScope) {
  if (path.startsWith("/")) return path;
  if (!parent) throw new TypeError("Relative child path requires a list template");
  return (parent.path === "/" ? "" : parent.path) + "/" + String(parent.index) + (path ? "/" + path : "");
}

// Repeated references are legal. Keep keys stable when unrelated children move.
export function referenceKeys(ids: readonly string[]) {
  const counts = new Map<string, number>();
  return ids.map(id => {
    const occurrence = counts.get(id) ?? 0;
    counts.set(id, occurrence + 1);
    return String(occurrence) + ":" + id;
  });
}

export function useChildren({ children, surface, template, renderChild }: ChildrenProps) {
  const model = surface?.model;
  const path = Array.isArray(children) ? undefined : absolute(children.path, template);
  const subscribe = useCallback((notify: () => void) => {
    if (path && model) return model.subscribe(path, notify);
    return () => undefined;
  }, [model, path]);
  const read = () => path && model?.read(path);
  const items = useSyncExternalStore(subscribe, read, read);
  if (Array.isArray(children)) {
    const keys = referenceKeys(children);
    return {
      count: children.length,
      key: (i: number) => keys[i] as string,
      id: (i: number) => children[i] as string,
      render: (i: number) => renderChild(children[i] as string, template),
    };
  }
  if (!model || !path) throw new TypeError("Templated children require a surface model");
  const { componentId } = children;
  return {
    count: Array.isArray(items) ? items.length : 0,
    key: (index: number) => componentId + ":" + path + ":" + String(index),
    id: () => componentId,
    render: (index: number) => renderChild(componentId, { path, index }),
  };
}
