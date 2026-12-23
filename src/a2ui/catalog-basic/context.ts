import { createContext } from "react";
import type { ControlProps } from "./binding";
import type { LayoutProps } from "./children";

/** Supply trusted host callbacks separately from wire properties when rendering through CatalogRegistry. */
export const BasicCatalogContext = createContext<(
  Pick<ControlProps, "processor" | "surfaceId" | "template"> & Pick<LayoutProps, "surface" | "renderChild">
) | null>(null);
