import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, type CSSProperties } from "react";
import { ScrollArea } from "../../ui/navigation";
import { useControl } from "./binding";
import { useChildren, type ChildrenProps } from "./children";
import { Feedback } from "./feedback";

export interface ListProps extends ChildrenProps {
  direction?: "vertical" | "horizontal";
}

type Items = ReturnType<typeof useChildren>;

export function List(props: ListProps) {
  const items = useChildren(props);
  const horizontal = props.direction === "horizontal";
  const control = useControl(props);
  const aria = { ...control.aria, "aria-label": control.aria["aria-label"] ?? "List" };
  const align = props.align ?? "stretch";
  const list = items.count > 100 ? <WindowedList key={props.direction} {...{ items, horizontal, aria, align }} /> : (
    <ScrollArea {...aria} orientation={props.direction ?? "vertical"} style={{ maxHeight: "20rem" }}>
      <div role="list" style={{ display: "flex", flexDirection: horizontal ? "row" : "column", alignItems: align,
        gap: "var(--oc-layout-gap, .75rem)" }}>
        {Array.from({ length: items.count }, (_, index) => (
          <div key={items.key(index)} role="listitem" style={{ flexShrink: 0 }}>{items.render(index)}</div>
        ))}
      </div>
    </ScrollArea>
  );
  return <>{list}<Feedback {...control} /></>;
}

interface WindowProps {
  items: Items;
  horizontal: boolean;
  aria: ReturnType<typeof useControl>["aria"];
  align: string;
}

function WindowedList({ items, horizontal, aria, align }: WindowProps) {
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
    <ScrollArea ref={viewport} {...aria} orientation={horizontal ? "horizontal" : "vertical"}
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
