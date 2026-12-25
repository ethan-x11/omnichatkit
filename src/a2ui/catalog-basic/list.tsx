import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, type CSSProperties } from "react";
import { ScrollArea } from "../../ui/navigation";
import { useControl } from "./binding";
import { useChildren, type ChildrenProps } from "./children";
import { useParts } from "./class-names";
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
  const parts = useParts("List");
  const list = items.count > 100 ? <WindowedList key={props.direction} {...{ items, horizontal, aria, align, parts }} /> : (
    <ScrollArea data-a2ui="List" className={parts.root} {...aria} orientation={props.direction ?? "vertical"}>
      <div role="list" data-slot="oc-list" data-align={align} className={parts.list}>
        {Array.from({ length: items.count }, (_, index) => (
          <div key={items.key(index)} role="listitem" data-slot="oc-list-item" className={parts.item}>{items.render(index)}</div>
        ))}
      </div>
    </ScrollArea>
  );
  return <>{list}<Feedback {...control} className={parts.error} /></>;
}

interface WindowProps {
  items: Items;
  horizontal: boolean;
  aria: ReturnType<typeof useControl>["aria"];
  align: string;
  parts: ReturnType<typeof useParts<"List">>;
}

function WindowedList({ items, horizontal, aria, align, parts }: WindowProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    horizontal, count: items.count, getItemKey: items.key, getScrollElement: () => viewport.current,
    estimateSize: () => horizontal ? 176 : 56, overscan: 8, gap: 12,
    initialRect: { width: 640, height: 320 },
  });
  const size = virtual.getTotalSize();
  // Measured offsets are the only geometry a host cannot restyle. The stylesheet handles the rest.
  const style: CSSProperties = horizontal ? { width: size } : { height: size };
  const visible = virtual.getVirtualItems();
  return (
    <ScrollArea ref={viewport} data-a2ui="List" className={parts.root} {...aria} orientation={horizontal ? "horizontal" : "vertical"}>
      <div role="list" data-slot="oc-list" data-align={align} data-windowed="" className={parts.list} style={style}>
        {visible.map(({ index, key, start }, position) => (
          <div role="listitem" key={key} ref={virtual.measureElement} data-index={index}
            aria-posinset={index + 1} aria-setsize={items.count} data-slot="oc-list-item" className={parts.item}
            style={horizontal ? { marginLeft: position === 0 ? start : 12 } : { transform: "translateY(" + String(start) + "px)" }}>
            {items.render(index)}
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}
