import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";

const variants = cva("btn", {
  variants: {variant: {default:"primary", outline:"outline-btn", ghost:"ghost-btn"}},
  defaultVariants: {variant:"default"},
});

export function Button({asChild, variant, className, ...props}:ComponentProps<"button"> & VariantProps<typeof variants> & {asChild?: boolean}){
  const Tag = asChild ? Slot : "button";
  return <Tag className={twMerge(variants({variant}),className)} {...props}/>;
}
