import type { ComponentPropsWithRef } from "react";

/** Shared loading placeholder for native elements without the slot or class merging dependencies. */
export function Skeleton(props: ComponentPropsWithRef<"div">) {
  return <div {...props} aria-hidden="true" data-slot="oc-skeleton" />;
}
