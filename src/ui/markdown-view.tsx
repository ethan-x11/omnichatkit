import { lazy, type ComponentPropsWithRef } from "react";
import { twMerge } from "tailwind-merge";

// Allow bundlers to drop the parser chunk when only other UI exports are used.
const MarkdownDocument = /* @__PURE__ */ lazy(() => import("./markdown-document"));

export interface MarkdownViewProps extends Omit<ComponentPropsWithRef<"div">, "children" | "dangerouslySetInnerHTML"> {
  /** Untrusted Markdown source. Raw HTML is disabled. */
  children: string;
  /** Append-only updates. Set to false at completion to resolve document-wide references. */
  streaming?: boolean;
}

export function MarkdownView({ children, streaming = false, className, ...props }: MarkdownViewProps) {
  return (
    <div {...props} className={twMerge(className)} data-slot="oc-markdown-view">
      <MarkdownDocument source={children} streaming={streaming} />
    </div>
  );
}
