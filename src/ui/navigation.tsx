import { Slot, Slottable } from "@radix-ui/react-slot";
import {
  useId, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode, type Ref,
} from "react";
import { twMerge } from "tailwind-merge";
import { usePopup, type OverlayProps } from "./overlays";

interface Choice {
  value: string;
  disabled?: boolean;
}

function enabledItems<T extends Choice>(items: readonly T[]) {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.value)) throw new RangeError("Duplicate navigation item value");
    seen.add(item.value);
  }
  return items.filter(item => !item.disabled);
}

function step<T extends Choice>(items: readonly T[], current: string, key: string, horizontal = false) {
  const index = items.findIndex(item => item.value === current);
  if (key === "Home") return items[0];
  if (key === "End") return items.at(-1);
  if (key === (horizontal ? "ArrowRight" : "ArrowDown")) return items[index + 1] ?? items[0];
  if (key === (horizontal ? "ArrowLeft" : "ArrowUp")) return items[index - 1] ?? items.at(-1);
  return undefined;
}

type ContainerProps = Omit<ComponentPropsWithRef<"div">, "defaultValue" | "onSelect"> & { asChild?: boolean };

export interface TabItem extends Choice {
  title: ReactNode;
  content: ReactNode;
}

export interface TabsProps extends ContainerProps {
  label: string;
  items: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: "horizontal" | "vertical";
}

export function Tabs(props: TabsProps) {
  return <TabPanels {...props} />;
}

/** Keep both children mounted when a responsive workspace switches between tabs and columns. */
export function TabPanels({
  label, items, value, defaultValue, onValueChange, orientation = "horizontal",
  asChild, children, className, split = false, parts = {}, ...props
}: TabsProps & { split?: boolean; parts?: Partial<Record<"list" | "tab" | "panel", string | undefined>> }) {
  const id = useId();
  const enabled = enabledItems(items);
  const [local, setLocal] = useState(defaultValue);
  const active = enabled.find(item => item.value === (value ?? local)) ?? enabled[0];
  const Root = asChild ? Slot : "div";
  function select(item: TabItem) {
    if (item === active || item.disabled) return;
    if (value === undefined) setLocal(item.value);
    onValueChange?.(item.value);
  }
  const current = split ? -1 : items.findIndex(item => item === active);
  // A new value can hide the panel that holds the focus. Hand it to the open tab instead of losing it to the page.
  useLayoutEffect(() => {
    if (document.activeElement?.closest("[role=tabpanel][hidden]")?.id.startsWith(id + "-panel-"))
      document.getElementById(id + "-tab-" + String(current))?.focus();
  }, [id, current]);
  return (
    <Root {...props} data-slot="oc-tabs" data-orientation={orientation} className={twMerge(className)}>
      {asChild && <Slottable>{children}</Slottable>}
      {!split && <div role="tablist" aria-label={label} aria-orientation={orientation} data-slot="oc-tab-list"
        className={parts.list}>
        {items.map((item, index) => (
          <button key={item.value} type="button" role="tab" data-slot="oc-tab" className={parts.tab} disabled={item.disabled}
            id={id + "-tab-" + String(index)} aria-controls={id + "-panel-" + String(index)}
            tabIndex={active === item ? 0 : -1} aria-selected={active === item}
            onClick={() => { select(item); }}
            onKeyDown={event => {
              const next = step(enabled, item.value, event.key, orientation === "horizontal");
              if (!next) return;
              event.preventDefault();
              event.currentTarget.ownerDocument.getElementById(id + "-tab-" + String(items.indexOf(next)))?.focus();
              select(next);
            }}>
            {item.title}
          </button>
        ))}
      </div>}
      {items.map((item, index) => (
        <div key={item.value} id={id + "-panel-" + String(index)} data-slot="oc-tab-panel" className={parts.panel}
          {...(!split && { role: "tabpanel", "aria-labelledby": id + "-tab-" + String(index), hidden: active !== item, tabIndex: 0 })}>
          {item.content}
        </div>
      ))}
    </Root>
  );
}

export interface CollapsibleProps extends OverlayProps {
  ref?: Ref<HTMLButtonElement>;
  disabled?: boolean;
}

export function Collapsible({
  trigger, asChild, children, open, defaultOpen = false, onOpenChange, ref, disabled, className, style,
}: CollapsibleProps) {
  const [local, setLocal] = useState(defaultOpen);
  const expanded = open ?? local;
  const id = useId();
  const Trigger = asChild ? Slot : "button";
  return (
    <>
      <Trigger {...(asChild ? {} : { type: "button" })} ref={ref} disabled={disabled}
        data-slot="oc-collapsible" aria-expanded={expanded} aria-controls={id}
        className={twMerge(className)} style={style}
        onClick={event => {
          if (event.defaultPrevented || disabled) return;
          if (open === undefined) setLocal(!expanded);
          onOpenChange?.(!expanded);
        }}>
        {trigger}
      </Trigger>
      <div data-slot="oc-collapsible-content" id={id} hidden={!expanded}>{children}</div>
    </>
  );
}

export interface ScrollAreaProps extends ComponentPropsWithRef<"div"> {
  asChild?: boolean;
  orientation?: "horizontal" | "vertical" | "both";
}

export function ScrollArea({ asChild, orientation = "vertical", className, ...props }: ScrollAreaProps) {
  const Root = asChild ? Slot : "div";
  const named = props["aria-label"] ?? props["aria-labelledby"];
  return <Root role={named ? "region" : "group"} tabIndex={0} {...props} className={twMerge(className)}
    data-slot="oc-scroll-area" data-orientation={orientation} />;
}

export interface CommandItem extends Choice {
  className?: string | undefined;
  label: string;
  /** Custom option body. The plain label remains searchable. */
  content?: ReactNode;
  keywords?: readonly string[];
  icon?: ReactNode;
}

interface Actions {
  items: readonly CommandItem[];
  onSelect: (value: string) => void;
}

export interface CommandProps extends ContainerProps, Actions {
  label: string;
  defaultActiveValue?: string | null;
  placeholder?: string;
  empty?: ReactNode;
}

export function Command({
  items, label, defaultActiveValue, placeholder, empty = "No results", onSelect, asChild, children, className, ...props
}: CommandProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<string>();
  const term = query.trim().toLowerCase();
  const results = items.filter(item => [item.label, ...(item.keywords ?? [])].some(text => text.toLowerCase().includes(term)));
  const enabled = enabledItems(results);
  const active = enabled.find(item => item.value === (current ?? defaultActiveValue)) ?? enabled[0];
  const Root = asChild ? Slot : "div";
  function focus(item?: CommandItem) {
    if (!item) return;
    input.current?.ownerDocument.getElementById(id + "-" + String(results.indexOf(item)))?.focus();
  }

  return (
    <Root {...props} data-slot="oc-command" className={twMerge(className)}>
      {asChild && <Slottable>{children}</Slottable>}
      <input ref={input} data-slot="oc-input" type="search" aria-label={label} aria-controls={id}
        placeholder={placeholder} value={query}
        onChange={event => { setQuery(event.target.value); setCurrent(undefined); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            focus(event.key === "ArrowDown" ? active : enabled.at(-1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (active) onSelect(active.value);
          } else if (event.key === "Escape" && query) {
            event.preventDefault();
            setQuery("");
            setCurrent(undefined);
          }
        }} />
      <div id={id} role="listbox" aria-label={label} data-slot="oc-command-list" hidden={!results.length}>
        {results.map((item, index) => (
          <button type="button" key={item.value} id={id + "-" + String(index)} disabled={item.disabled}
            className={item.className} data-slot="oc-command-item" role="option" aria-selected={item === active} tabIndex={item === active ? 0 : -1}
            onFocus={() => { setCurrent(item.value); }} onClick={() => { onSelect(item.value); }}
            onKeyDown={event => {
              const next = step(enabled, item.value, event.key);
              if (event.key === "Escape" || next) {
                event.preventDefault();
                if (next) focus(next);
                else input.current?.focus();
              }
            }}>
            {item.icon}{item.content ?? item.label}
          </button>
        ))}
      </div>
      {!results.length && <div role="status" data-slot="oc-command-empty">{empty}</div>}
    </Root>
  );
}

export interface DropdownMenuProps extends Omit<OverlayProps, "children">, Actions {
  ref?: Ref<HTMLDivElement>;
}

export function DropdownMenu(props: DropdownMenuProps) {
  const { items, onSelect, asChild } = props;
  const { state, panel } = usePopup(props, false);
  const enabled = enabledItems(items);
  const [current, setCurrent] = useState<string>();
  const typed = useRef({ text: "", time: 0 });
  const active = enabled.find(item => item.value === current) ?? enabled[0];
  const Trigger = asChild ? Slot : "button";

  function open(item?: CommandItem) {
    if (!item) return;
    typed.current.text = "";
    setCurrent(item.value);
    state.change(true);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, item: CommandItem) {
    if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey)) {
      event.preventDefault();
      state.change(false);
      return;
    }
    let next = step(enabled, item.value, event.key);
    if (event.key.length === 1 && event.key !== " " && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const previous = typed.current;
      const text = (event.timeStamp - previous.time < 600 ? previous.text : "") + event.key.toLowerCase();
      typed.current = { text, time: event.timeStamp };
      next = enabled.find(action => action.label.toLowerCase().startsWith(text));
    }
    if (!next) return;
    event.preventDefault();
    panel.current?.querySelectorAll("button")[items.indexOf(next)]?.focus();
  }

  return (
    <>
      <Trigger {...(asChild ? {} : { type: "button" })} ref={state.trigger} id={state.id + "-trigger"}
        data-slot="oc-dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={state.visible}
        aria-controls={state.visible ? state.id : undefined} aria-disabled={!enabled.length}
        onClick={event => {
          if (event.defaultPrevented) return;
          if (state.visible) state.change(false);
          else open(enabled[0]);
        }}
        onKeyDown={event => {
          if (!event.defaultPrevented && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            open(event.key === "ArrowDown" ? enabled[0] : enabled.at(-1));
          }
        }}>
        {props.trigger}
      </Trigger>
      {state.visible && (
        <div ref={panel} id={state.id} role="menu" aria-labelledby={state.id + "-trigger"} popover="manual"
          data-slot="oc-dropdown-menu" className={twMerge(props.className)} style={props.style}>
          {items.map(item => (
            <button key={item.value} data-slot="oc-menu-item" type="button" role="menuitem" disabled={item.disabled}
              tabIndex={item === active ? 0 : -1} onFocus={() => { setCurrent(item.value); }}
              onKeyDown={event => { navigate(event, item); }}
              onClick={() => { state.change(false); onSelect(item.value); }}>
              {item.icon}{item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
