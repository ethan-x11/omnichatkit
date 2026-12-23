import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentPropsWithRef, ReactElement } from "react";
import { twMerge } from "tailwind-merge";

type FieldProps<Tag extends "input" | "textarea" | "select"> = ComponentPropsWithRef<Tag> & {
  /** Supply one compatible form element to receive the field props and ref. */
  asChild?: boolean;
};

export type InputProps = FieldProps<"input">;
export type TextareaProps = FieldProps<"textarea">;
export type SelectProps = FieldProps<"select">;
export type CheckboxProps = Omit<InputProps, "type">;
export type SwitchProps = Omit<CheckboxProps, "role">;
export type SliderProps = Omit<InputProps, "type">;

export function Input({ asChild, className, ...props }: InputProps) {
  const Field = asChild ? Slot : "input";
  return <Field {...props} className={twMerge(className)} data-slot="oc-input" />;
}

export function Textarea({ asChild, className, ...props }: TextareaProps) {
  const Field = asChild ? Slot : "textarea";
  return <Field {...props} className={twMerge(className)} data-slot="oc-textarea" />;
}

export function Select({ asChild, className, ...props }: SelectProps) {
  const Field = asChild ? Slot : "select";
  return <Field {...props} className={twMerge(className)} data-slot="oc-select" />;
}

export function Checkbox({ asChild, className, ...props }: CheckboxProps) {
  const Field = asChild ? Slot : "input";
  return <Field {...props} type="checkbox" className={twMerge(className)} data-slot="oc-checkbox" />;
}

export function Switch({ asChild, className, ...props }: SwitchProps) {
  const Field = asChild ? Slot : "input";
  return <Field {...props} type="checkbox" role="switch" className={twMerge(className)} data-slot="oc-switch" />;
}

export function Slider({ asChild, className, ...props }: SliderProps) {
  const Field = asChild ? Slot : "input";
  return <Field {...props} type="range" className={twMerge(className)} data-slot="oc-slider" />;
}

const buttonClasses = cva("oc-button", {
  variants: {
    variant: { primary: "oc-primary", borderless: "oc-borderless", outline: "oc-outline" },
  },
  defaultVariants: { variant: "primary" },
});

export type ButtonProps = VariantProps<typeof buttonClasses> & (
  | (ComponentPropsWithRef<"button"> & { asChild?: false })
  | (ComponentPropsWithRef<typeof Slot> & { asChild: true; children: ReactElement })
);

export function Button({ asChild, ref, variant, className, ...props }: ButtonProps) {
  const classes = twMerge(buttonClasses({ variant }), className);
  if (asChild) {
    return <Slot {...props} ref={ref} className={classes} data-slot="oc-button" />;
  }
  return <button type="button" {...props} ref={ref} className={classes} data-slot="oc-button" />;
}
