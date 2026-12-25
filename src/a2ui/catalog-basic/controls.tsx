import { domAnimation, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { useId, useState, type ComponentPropsWithRef, type CSSProperties, type ReactNode } from "react";
import { useLayoutTokens } from "../../motion/provider";
import { Button as UIButton, Checkbox, Input, Slider as Range, Textarea } from "../../ui/forms";
import { coerceDynamicBoolean } from "../expressions/coercion";
import { splitIso } from "../functions/date";
import type { BasicNavigation } from "../functions/navigation";
import type { Action } from "../validation";
import { useControl, type ControlProps, type FieldProps } from "./binding";
import type { LayoutProps } from "./children";
import { useParts } from "./class-names";
import { Feedback } from "./feedback";

type Control = ReturnType<typeof useControl>;

interface FrameProps {
  name: "TextField" | "Slider" | "DateTimeInput";
  control: Control;
  label: string;
  children: ReactNode;
}

function Field({ name, control, label, children }: FrameProps) {
  const parts = useParts(name);
  return (
    <div data-slot="oc-field" data-a2ui={name} className={parts.root}>
      <label inert={control.aria.inert}><span data-slot="oc-field-label" className={parts.label}>{label}</span>{children}</label>
      <Feedback {...control} className={parts.error} />
    </div>
  );
}

export interface ButtonProps extends ControlProps, Pick<LayoutProps, "renderChild">,
  Pick<ComponentPropsWithRef<"button">, "ref" | "onClick" | "disabled" | "aria-haspopup" | "aria-expanded" | "aria-controls"> {
  id: string;
  child: string;
  action: Action;
  variant?: "default" | "primary" | "borderless";
  navigation?: BasicNavigation;
}

export function Button(props: ButtonProps) {
  const { processor, surfaceId, id, child, renderChild, action, variant = "default", template, navigation } = props;
  const control = useControl(props);
  const parts = useParts("Button");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { press } = useLayoutTokens();
  const error = control.error ?? (failed ? "Action failed. Try again." : undefined);

  async function dispatch() {
    setBusy(true);
    setFailed(false);
    try {
      await processor.dispatchAction(surfaceId, id, action, template && { template }, navigation);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <UIButton asChild className={parts.root} variant={variant === "default" ? "outline" : variant}>
        <m.button type="button" data-a2ui="Button" {...press} {...control.input} aria-busy={busy} aria-disabled={busy} ref={props.ref}
          aria-haspopup={props["aria-haspopup"]} aria-expanded={props["aria-expanded"]} aria-controls={props["aria-controls"]}
          aria-describedby={error ? control.errorId : undefined}
          disabled={props.disabled || control.pending || Boolean(control.error)} onClick={event => {
            // Native disabling would drop keyboard focus while the action runs.
            if (busy) return;
            props.onClick?.(event);
            if (!event.defaultPrevented) void dispatch();
          }}>
          {renderChild(child, template)}
          {busy && <span data-slot="oc-action-spinner" role="status" aria-label="Working" className={parts.spinner} />}
        </m.button>
      </UIButton>
      <Feedback {...control} error={error} className={parts.error} />
    </LazyMotion>
  );
}

export interface TextFieldProps extends FieldProps<string> {
  label: string;
  placeholder?: string;
  variant?: "shortText" | "longText" | "number" | "obscured";
}

function text(value: unknown) {
  return value == null ? "" : typeof value === "string" ? value : JSON.stringify(value);
}

export function TextField(props: TextFieldProps) {
  const { label, variant, placeholder } = props;
  const control = useControl(props, "string", props.value);
  const parts = useParts("TextField");
  const field = { ...control.input, className: parts.input, placeholder, value: text(control.value) };
  return (
    <Field name="TextField" control={control} label={label}>
      {variant === "longText"
        ? <Textarea {...field} onChange={event => { control.write(event.target.value); }} />
        : <Input {...field} type={variant === "number" ? "number" : variant === "obscured" ? "password" : "text"}
          onChange={event => { control.write(event.target.value); }} />}
    </Field>
  );
}

export interface CheckBoxProps extends FieldProps<boolean> {
  label: string;
}

export function CheckBox(props: CheckBoxProps) {
  const control = useControl(props, "boolean", props.value);
  const parts = useParts("CheckBox");
  const checked = coerceDynamicBoolean(control.value);
  const { press } = useLayoutTokens();
  return (
    <div data-slot="oc-field" data-a2ui="CheckBox" className={parts.root}>
      <label data-slot="oc-choice" inert={control.aria.inert}>
        <LazyMotion features={domAnimation} strict>
          <span data-slot="oc-check">
            <Checkbox {...control.input} className={parts.input} checked={checked} onChange={event => { control.write(event.target.checked); }} />
            <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2">
              <m.path d="M4 9l3 3 7-7" initial={false} animate={{ pathLength: checked ? 1 : 0 }} transition={press.transition} />
            </svg>
          </span>
        </LazyMotion>
        <span data-slot="oc-choice-label" className={parts.label}>{props.label}</span>
      </label>
      <Feedback {...control} className={parts.error} />
    </div>
  );
}

export interface ChoicePickerProps extends FieldProps<string[]> {
  options: readonly { label: string; value: string }[];
  displayStyle?: "checkbox" | "chips";
  filterable?: boolean;
  variant?: "multipleSelection" | "mutuallyExclusive";
}

export function ChoicePicker(props: ChoicePickerProps) {
  const { label = "Choices", options, filterable, displayStyle, variant } = props;
  const control = useControl(props, "stringList", props.value);
  const parts = useParts("ChoicePicker");
  const multiple = variant === "multipleSelection";
  const chips = displayStyle === "chips";
  const [query, setQuery] = useState("");
  const selected = Array.isArray(control.value) && control.value.every(v => typeof v === "string") ? control.value : [];
  const term = filterable ? query.trim().toLowerCase() : "";
  const visible = options.filter(item => item.label.toLowerCase().includes(term));
  const legend = useId();
  return (
    <fieldset data-slot="oc-field" data-a2ui="ChoicePicker" className={parts.root} role={multiple ? undefined : "radiogroup"}
      {...control.input} aria-labelledby={control.aria["aria-label"] ? undefined : legend}>
      <legend id={legend} data-slot="oc-field-label" className={parts.label}>{label}</legend>
      {filterable && <Input type="search" className={parts.filter} aria-label={"Filter " + label} placeholder="Filter options"
        value={query} onChange={event => { setQuery(event.target.value); }} />}
      <div data-slot="oc-options" className={parts.options}>
        {visible.map(item => {
          // One group can hold a single checked radio. Extra values in the model stay unselected.
          const active = multiple ? selected.includes(item.value) : selected[0] === item.value;
          function toggle() {
            control.write(!multiple ? [item.value] : active ? selected.filter(v => v !== item.value) : [...selected, item.value]);
          }
          const input = { checked: active, onChange: toggle, className: parts.input };
          return chips && multiple ? (
            <UIButton key={item.value} className={parts.option} aria-pressed={active} variant={active ? "primary" : "outline"}
              onClick={toggle}>
              {item.label}
            </UIButton>
          ) : (
            <label key={item.value} data-slot={chips ? "oc-chip" : "oc-choice"} className={parts.option}>
              {multiple ? <Checkbox {...input} /> : <input type="radio" name={legend} data-slot="oc-radio" {...input} />}
              <span data-slot="oc-choice-label">{item.label}</span>
            </label>
          );
        })}
        {!visible.length && <span role="status">No matches</span>}
      </div>
      <Feedback {...control} className={parts.error} />
    </fieldset>
  );
}

export interface SliderProps extends FieldProps<number> {
  min?: number;
  max: number;
  steps?: number;
}

export function Slider(props: SliderProps) {
  const { label = "Value", min = 0, max, steps } = props;
  const control = useControl(props, "number", props.value);
  const parts = useParts("Slider");
  const value = typeof control.value === "number" ? Math.min(max, Math.max(min, control.value)) : min;
  const fill = { "--oc-slider-fill": String(max > min ? 100 * (value - min) / (max - min) : 0) + "%" } as CSSProperties;
  return (
    <Field name="Slider" control={control} label={label}>
      <Range {...control.input} className={parts.input} style={fill} value={value} min={min} max={max} step={steps ? (max - min) / steps : "any"}
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        onChange={event => { control.write(event.target.valueAsNumber); }} />
    </Field>
  );
}

export interface DateTimeInputProps extends FieldProps<string> {
  enableDate?: boolean;
  enableTime?: boolean;
  min?: string;
  max?: string;
}

/** Native editors reject offsets and parts they don't edit, and then show nothing. */
function editorValue(value: string, type: string, midnight = "00:00") {
  const { date, time } = splitIso(value);
  if (type === "date") return date;
  if (type === "time") return time;
  return date && `${date}T${time || midnight}`;
}

export function DateTimeInput(props: DateTimeInputProps) {
  const { enableDate, enableTime, min, max } = props;
  const control = useControl(props, "string", props.value);
  const parts = useParts("DateTimeInput");
  if (!enableDate && !enableTime) return null;
  const type = enableDate ? enableTime ? "datetime-local" : "date" : "time";
  const label = props.label ?? (enableDate ? enableTime ? "Date and time" : "Date" : "Time");
  // Native editors use wall time. Preserve an existing ISO offset without shifting to the browser's zone.
  const raw = text(control.value);
  return (
    <Field name="DateTimeInput" control={control} label={label}>
      <Input {...control.input} className={parts.input} type={type} value={editorValue(raw, type)}
        min={min && editorValue(min, type)} max={max && editorValue(max, type, "23:59")}
        onChange={event => {
          const next = event.target.value;
          control.write(next && enableTime ? next + splitIso(raw).offset : next);
        }} />
    </Field>
  );
}
