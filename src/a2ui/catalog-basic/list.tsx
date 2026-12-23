import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, type CSSProperties } from "react";
import { ScrollArea } from "../../ui/navigation";
import { useChildren, type ChildrenProps } from "./children";

export interface ListProps extends ChildrenProps {
  direction?: "vertical" | "horizontal";
}

type Items = ReturnType<typeof useChildren>;

export function List(props: ListProps) {
  const items = useChildren(props);
  const horizontal = props.direction === "horizontal";
  const label = props["@accessibility"]?.label ?? "List";
  const align = props.align ?? "stretch";
  if (items.count > 100) return <WindowedList key={props.direction} {...{ items, horizontal, label, align }} />;
  return (
    <ScrollArea aria-label={label} orientation={props.direction ?? "vertical"} style={{ maxHeight: "20rem" }}>
      <div role="list" style={{ display: "flex", flexDirection: horizontal ? "row" : "column", alignItems: align,
        gap: "var(--oc-layout-gap, .75rem)" }}>
        {Array.from({ length: items.count }, (_, index) => (
          <div key={items.key(index)} role="listitem" style={{ flexShrink: 0 }}>{items.render(index)}</div>
        ))}
      </div>
    </ScrollArea>
  );
}

interface WindowProps {
  items: Items;
  horizontal: boolean;
  label: string;
  align: string;
}

function WindowedList({ items, horizontal, label, align }: WindowProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    horizontal, count: items.count, getItemKey: items.key, getScrollElement: () => viewport.current,
    estimateSize: () => horizontal ? 176 : 56, overscan: 8, gap: 12,
    initialRect: { width: 640, height: 320 },
  });
  const size = virtual.getTotalSize();
  // Horizontal items stay in normal block flow for cross-axis sizing.
  const style: CSSProperties = horizontal
    ? { width: size, display: "flex", alignItems: align }
    : { height: size, position: "relative" };
  const visible = virtual.getVirtualItems();
  return (
    <ScrollArea ref={viewport} aria-label={label} orientation={horizontal ? "horizontal" : "vertical"}
      style={{ maxHeight: "20rem" }}>
      <div role="list" style={style}>
        {visible.map(({ index, key, start }, position) => (
          <div role="listitem" key={key} ref={virtual.measureElement} data-index={index}
            aria-posinset={index + 1} aria-setsize={items.count}
            style={horizontal
              ? { flexShrink: 0, marginLeft: position === 0 ? start : 12 }
              : { position: "absolute", top: 0, width: "100%", display: "grid", justifyItems: align,
                transform: "translateY(" + String(start) + "px)" }}>
            {items.render(index)}
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
