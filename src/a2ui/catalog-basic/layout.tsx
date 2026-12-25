import { AnimatePresence, domMax, LayoutGroup, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { isValidElement, useId, useState, type CSSProperties, type ReactNode } from "react";
import { useLayoutTokens } from "../../motion/provider";
import { TabPanels } from "../../ui/navigation";
import { Dialog } from "../../ui/overlays";
import { Card as UICard, Separator } from "../../ui/surfaces";
import { useControl, type ContentProps } from "./binding";
import { referenceKeys, useChildren, type ChildrenProps, type LayoutProps } from "./children";
import { useParts } from "./class-names";
import { Feedback } from "./feedback";

export interface FlexProps extends ChildrenProps {
  justify?: "start" | "center" | "end" | "stretch" | "spaceBetween" | "spaceAround" | "spaceEvenly";
  /** Pixel gap inherited by nested layouts. */
  gap?: number;
}

// Only these renderers need layout projection. The main motion provider stays on domAnimation.
function Group({ children }: { children: ReactNode }) {
  const id = useId();
  return (
    <LazyMotion features={domMax} strict>
      <LayoutGroup id={id}>{children}</LayoutGroup>
    </LazyMotion>
  );
}

function Flex(props: FlexProps & { name: "Row" | "Column" }) {
  const { name, gap, align = "stretch", justify = "start", surface } = props;
  const children = useChildren(props);
  const control = useControl(props);
  const parts = useParts(name);
  const { a2ui } = useLayoutTokens();
  // Custom properties carry values from the message. The stylesheet applies them, so host rules still win.
  const style = { "--oc-layout-gap": gap === undefined ? undefined : String(gap) + "px" } as CSSProperties;
  return (
    <Group>
      <div style={style} data-slot={"oc-" + name.toLowerCase()} data-a2ui={name} data-justify={justify} data-align={align}
        className={parts.root} role="group" {...control.aria}>
        <AnimatePresence initial={false}>
          {Array.from({ length: children.count }, (_, index) => {
            const child = surface?.getComponent(children.id(index));
            const weight = child?.["@weight"] ?? child?.weight;
            const grow = typeof weight === "number" && weight >= 0 ? weight : Number(justify === "stretch");
            return (
              <m.div key={children.key(index)} layout={a2ui.initial !== false && "position"} {...a2ui}
                data-slot="oc-item" className={parts.item} style={{ "--oc-weight": grow } as object}>
                {children.render(index)}
              </m.div>
            );
          })}
        </AnimatePresence>
      </div>
      <Feedback {...control} className={parts.error} />
    </Group>
  );
}

export function Row(props: FlexProps) {
  return <Flex {...props} name="Row" />;
}

export function Column(props: FlexProps) {
  return <Flex {...props} name="Column" />;
}

export interface CardProps extends LayoutProps {
  child: string;
}

export function Card(props: CardProps) {
  const control = useControl(props);
  const parts = useParts("Card");
  return <UICard data-a2ui="Card" className={parts.root} role="group" {...control.aria}>
    {props.renderChild(props.child, props.template)}
    <Feedback {...control} className={parts.error} />
  </UICard>;
}

export interface DividerProps extends ContentProps {
  axis?: "horizontal" | "vertical";
}

export function Divider(props: DividerProps) {
  const control = useControl(props);
  const parts = useParts("Divider");
  return <><Separator data-a2ui="Divider" className={parts.root} {...control.aria}
    orientation={props.axis ?? "horizontal"} decorative={false} />
    <Feedback {...control} className={parts.error} /></>;
}

export interface TabsProps extends LayoutProps {
  tabs: readonly { title: string; child: string }[];
}

export function Tabs(props: TabsProps) {
  const { tabs, renderChild, template } = props;
  const control = useControl(props);
  const parts = useParts("Tabs");
  const [selected, select] = useState<string>();
  const { tab } = useLayoutTokens();
  const keys = referenceKeys(tabs.map(item => item.child));
  const active = selected && keys.includes(selected) ? selected : keys[0];
  if (active === undefined) return null;
  return (
    <Group>
      <TabPanels data-catalog-tabs="" data-a2ui="Tabs" className={parts.root} parts={parts} role="group" {...control.aria}
        label={control.aria["aria-label"] ?? "Tabs"} value={active} onValueChange={select}
        items={tabs.map(({ title, child }, index) => ({
          value: keys[index] as string,
          title: <>
            {title}
            {active === keys[index] && <m.span layoutId="active" transition={tab.transition}
              aria-hidden="true" data-slot="oc-tab-indicator" className={parts.indicator} />}
          </>,
          content: renderChild(child, template),
        }))} />
      <Feedback {...control} className={parts.error} />
    </Group>
  );
}

export interface ModalProps extends LayoutProps {
  trigger: string;
  content: string;
  title?: string;
  /** Set for a host-provided focusable trigger which forwards its ref and events. */
  triggerAsChild?: boolean;
}

export function Modal(props: ModalProps) {
  const { trigger, content, title, triggerAsChild, surface, renderChild, template } = props;
  const control = useControl(props);
  const parts = useParts("Modal");
  const [open, setOpen] = useState(false);
  const { a2ui } = useLayoutTokens();
  const opener = renderChild(trigger, template);
  const button = isValidElement(opener) && (opener.type === "button" || surface?.getComponent(trigger)?.component === "Button");
  const dialog = (
    <Dialog data-a2ui="Modal" {...(parts.root && { className: parts.root })} title={title ?? control.aria["aria-label"] ?? "Details"} open={open && !control.aria.inert} onOpenChange={setOpen}
      trigger={opener} asChild={triggerAsChild ?? button}>
      {open && <LazyMotion features={domMax} strict>
        <m.div {...a2ui} data-slot="oc-modal-content" className={parts.content}>{renderChild(content, template)}</m.div>
      </LazyMotion>}
    </Dialog>
  );
  return props["@accessibility"] || props["@checks"] ? (
    <div role="group" {...control.aria}>{dialog}<Feedback {...control} className={parts.error} /></div>
  ) : dialog;
}
