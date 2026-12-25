import { domAnimation, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ClassNamesContext, type A2UIClassNames } from "../../a2ui/catalog-basic/class-names";
import { useLayoutTokens } from "../../motion/provider";
import { Tabs } from "../../ui/navigation";
import { Dialog, type DialogProps } from "../../ui/overlays";
import { SurfaceErrorBoundary, SurfaceSkeleton } from "./recovery";
import { SurfaceView, useWorkspace, type CanvasProcessor, type CanvasSurface } from "./surface";

export type { CanvasSurface } from "./surface";

interface Common {
  /** Register basicCatalog and any custom catalogs with the processor before rendering. */
  processor: CanvasProcessor;
  title?: string;
  /** Extra classes per Basic Catalog component. An entry here replaces the provider's entry for that component. */
  a2uiClassNames?: A2UIClassNames;
  /** Restore host-owned renderer state before a manual retry. */
  onReloadSurface?: (surfaceId: string) => void | Promise<void>;
}

export type A2UICanvasProps = Common & (
  | { mode?: "inline"; surfaceId: string }
  | { mode: "docked"; surfaceId: string; children: ReactNode }
  | ({ mode: "modal"; surfaceId: string; trigger?: ReactNode }
    & Pick<DialogProps, "open" | "defaultOpen" | "onOpenChange">)
  | {
    mode: "tabs";
    surfaces: readonly CanvasSurface[];
    /** Surface ID of the open tab. The user switches freely without it. */
    value?: string;
    onValueChange?: (surfaceId: string) => void;
  }
);

function Dock({ title, host, children }: { title: string; host: ReactNode; children: ReactNode }) {
  const panelId = useId();
  const container = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; start: number; percent: number } | null>(null);
  const [percent, setPercent] = useState(45);
  const [stacked, setStacked] = useState(false);
  const { canvas } = useLayoutTokens();
  useLayoutEffect(() => {
    const node = container.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry) setStacked(entry.contentRect.width < 540);
    });
    observer.observe(node);
    return () => { observer.disconnect(); };
  }, []);

  function resize(value: number) {
    setPercent(Math.max(25, Math.min(75, Math.round(value))));
  }
  const size = "minmax(0, " + String(100 - percent) + "fr) 24px minmax(0, " + String(percent) + "fr)";
  const hostPane = <div data-slot="oc-canvas-host">{host}</div>;
  if (!children) return <div ref={container}>{hostPane}</div>;
  return (
    <div ref={container} data-slot="oc-canvas-dock" data-stacked={stacked}
      style={stacked ? { gridTemplateRows: size } : { gridTemplateColumns: size }}>
      {hostPane}
      <div role="separator" tabIndex={0} aria-controls={panelId} aria-label={"Resize " + title}
        aria-orientation={stacked ? "horizontal" : "vertical"} aria-valuemin={25} aria-valuemax={75}
        aria-valuenow={percent} aria-valuetext={String(percent) + "%"} data-slot="oc-canvas-handle"
        onKeyDown={event => {
          const step = stacked ? 5 : getComputedStyle(event.currentTarget).direction === "rtl" ? -5 : 5;
          if (event.key === "Home") resize(25);
          else if (event.key === "End") resize(75);
          else if (event.key === (stacked ? "ArrowUp" : "ArrowLeft")) resize(percent + step);
          else if (event.key === (stacked ? "ArrowDown" : "ArrowRight")) resize(percent - step);
          else return;
          event.preventDefault();
        }}
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointer: event.pointerId, start: stacked ? event.clientY : event.clientX, percent };
        }}
        onPointerMove={event => {
          const origin = drag.current;
          const rect = container.current?.getBoundingClientRect();
          if (!origin || origin.pointer !== event.pointerId || !rect) return;
          const span = stacked ? rect.height - event.currentTarget.offsetHeight : rect.width - event.currentTarget.offsetWidth;
          const delta = origin.start - (stacked ? event.clientY : event.clientX);
          const sign = !stacked && getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
          if (span > 0) resize(origin.percent + sign * 100 * delta / span);
        }}
        onLostPointerCapture={() => { drag.current = null; }} />
      <LazyMotion features={domAnimation} strict>
        <m.div role="region" aria-label={title} id={panelId} data-slot="oc-canvas-pane" {...canvas}>
          {children}
        </m.div>
      </LazyMotion>
    </div>
  );
}

export function A2UICanvas(props: A2UICanvasProps) {
  const { processor, title = "Canvas" } = props;
  const tabs = props.mode === "tabs" ? props.surfaces : undefined;
  const id = props.mode === "tabs" ? "" : props.surfaceId;
  const surfaces = useMemo(() => tabs ?? [{ surfaceId: id, title }], [tabs, id, title]);
  const snapshots = useWorkspace(processor, surfaces);
  const classNames = { ...useContext(ClassNamesContext), ...props.a2uiClassNames };
  const items = surfaces.flatMap(({ surfaceId, title: name }, index) => {
    const surface = snapshots[index];
    if (!surface) return [];
    return [{
      value: surfaceId, title: name,
      content: (
        <SurfaceErrorBoundary key={surfaceId} title={name} resetKey={surface}
            onReload={() => props.onReloadSurface?.(surfaceId)}>
          <ClassNamesContext value={classNames}>
            {surface.getComponent("root")
              ? <SurfaceView processor={processor} surfaceId={surfaceId} surface={surface} />
              : <SurfaceSkeleton title={name} />}
          </ClassNamesContext>
        </SurfaceErrorBoundary>
      ),
    }];
  });
  const current = items[0];
  if (props.mode === "docked") return <Dock title={title} host={props.children}>{current?.content}</Dock>;
  if (!current) return null;
  switch (props.mode) {
    case "tabs":
      return <Tabs label={title} items={items} data-slot-canvas="tabs"
        {...(props.value !== undefined && { value: props.value })}
        {...(props.onValueChange && { onValueChange: props.onValueChange })} />;
    case "modal":
      return <Dialog data-a2ui="Modal" title={title} trigger={props.trigger ?? title}
        {...(props.open !== undefined && { open: props.open })}
        {...(props.defaultOpen !== undefined && { defaultOpen: props.defaultOpen })}
        {...(props.onOpenChange && { onOpenChange: props.onOpenChange })}>
        {current.content}
      </Dialog>;
    default:
      return <div data-slot="oc-canvas-inline">{current.content}</div>;
  }
}
