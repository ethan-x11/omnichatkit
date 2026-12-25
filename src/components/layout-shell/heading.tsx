import type { ReactNode } from "react";

/** Sizes any image to its place. The title beside it names the chat, so assistive technology skips it. */
export function BrandIcon({ children }: { children: ReactNode }) {
  return <span data-slot="oc-brand-icon" aria-hidden>{children}</span>;
}

export interface HeadingProps {
  title?: string | undefined;
  subtitle?: ReactNode;
  icon?: ReactNode;
  headerActions?: ReactNode;
  headerClassName?: string | undefined;
  /** The Close button of a panel. */
  children?: ReactNode;
}

export function Heading({ title = "Chat", subtitle, icon, headerActions, headerClassName, children }: HeadingProps) {
  const name = <strong>{title}</strong>;
  return <div data-slot="oc-layout-heading" className={headerClassName}>
    {icon && <BrandIcon>{icon}</BrandIcon>}
    {/* A title alone keeps the original markup for existing host styles. */}
    {subtitle || icon || headerActions ?
      <div data-slot="oc-layout-titles">{name}{subtitle && <small>{subtitle}</small>}</div> : name}
    {headerActions && <div data-slot="oc-header-actions">{headerActions}</div>}
    {children}
  </div>;
}
