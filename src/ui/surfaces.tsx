import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { Separator as SeparatorPrimitive } from "@radix-ui/react-separator";
import { Slot } from "@radix-ui/react-slot";
import { useContext, type ComponentPropsWithRef } from "react";
import { twMerge } from "tailwind-merge";
import { CardDepth } from "./theme-scope";
import { Skeleton as NativeSkeleton } from "./skeleton";

type SurfaceProps<Tag extends "div" | "span"> = ComponentPropsWithRef<Tag> & { asChild?: boolean };
type Tone = "neutral" | "accent" | "success" | "warning" | "destructive";

export type CardProps = SurfaceProps<"div">;
export type BadgeProps = SurfaceProps<"span"> & { variant?: Tone };
export type AlertProps = SurfaceProps<"div"> & { variant?: Tone };
export type SkeletonProps = SurfaceProps<"div">;
export type SeparatorProps = ComponentPropsWithRef<typeof SeparatorPrimitive>;
export type AvatarProps = ComponentPropsWithRef<typeof AvatarPrimitive.Root>;
export type AvatarImageProps = ComponentPropsWithRef<typeof AvatarPrimitive.Image> & { alt: string };
export type AvatarFallbackProps = ComponentPropsWithRef<typeof AvatarPrimitive.Fallback>;

export function Card({ asChild, className, style, ...props }: CardProps) {
  const depth = useContext(CardDepth);
  const Root = asChild ? Slot : "div";
  const cardStyle = { ...style, "--oc-card-depth": depth };
  return (
    <CardDepth value={depth + 1}>
      <Root {...props} className={twMerge(className)} style={cardStyle}
        data-slot="oc-card" data-elevation={depth % 2 ? "raised" : "base"} />
    </CardDepth>
  );
}

export function Badge({ asChild, className, variant = "neutral", ...props }: BadgeProps) {
  const Root = asChild ? Slot : "span";
  return <Root {...props} className={twMerge(className)} data-slot="oc-badge" data-variant={variant} />;
}

export function Alert({ asChild, className, variant = "neutral", role = "alert", ...props }: AlertProps) {
  const Root = asChild ? Slot : "div";
  return <Root {...props} role={role} className={twMerge(className)} data-slot="oc-alert" data-variant={variant} />;
}

export function Skeleton({ asChild, className, ...props }: SkeletonProps) {
  if (asChild) return <Slot {...props} aria-hidden="true" className={twMerge(className)} data-slot="oc-skeleton" />;
  return <NativeSkeleton {...props} className={twMerge(className)} />;
}

export function Separator({ className, ...props }: SeparatorProps) {
  return <SeparatorPrimitive {...props} className={twMerge(className)} data-slot="oc-separator" />;
}

export function Avatar({ className, ...props }: AvatarProps) {
  return <AvatarPrimitive.Root {...props} className={twMerge(className)} data-slot="oc-avatar" />;
}

export function AvatarImage({ className, ...props }: AvatarImageProps) {
  return <AvatarPrimitive.Image {...props} className={twMerge(className)} data-slot="oc-avatar-image" />;
}

export function AvatarFallback({ className, ...props }: AvatarFallbackProps) {
  return <AvatarPrimitive.Fallback {...props} className={twMerge(className)} data-slot="oc-avatar-fallback" />;
}
