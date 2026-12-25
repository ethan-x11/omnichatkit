import type { ReactNode } from "react";

/** Sizes any image to its place. The title beside it names the chat, so assistive technology skips it. */
export function BrandIcon({ children }: { children: ReactNode }) {
  return <span data-slot="oc-brand-icon" aria-hidden>{children}</span>;
}

export interface HeadingProps {
  /** Null while the session list beside the chat shows it. */
  title?: string | null | undefined;
  subtitle?: ReactNode;
  icon?: ReactNode;
  headerActions?: ReactNode;
  headerClassName?: string | undefined;
  /** New chat, history and full screen. */
  controls?: ReactNode;
  /** The Close button of a panel. */
  children?: ReactNode;
}

export function Heading({ title = "Chat", subtitle, icon, headerActions, headerClassName, controls, children }: HeadingProps) {
  const name = title !== null && <strong>{title}</strong>;
  return <div data-slot="oc-layout-heading" className={headerClassName}>
    {icon && <BrandIcon>{icon}</BrandIcon>}
    {/* A title alone keeps the original markup for existing host styles. */}
    {name && (subtitle || icon || headerActions) ?
      <div data-slot="oc-layout-titles">{name}{subtitle && <small>{subtitle}</small>}</div> : name}
    {headerActions && <div data-slot="oc-header-actions">{headerActions}</div>}
    {controls && <div data-slot="oc-header-controls">{controls}</div>}
    {children}
  </div>;
}
