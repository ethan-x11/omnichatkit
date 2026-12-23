import { AnimatePresence, domMax, LayoutGroup, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { isValidElement, useId, useState, type ReactNode } from "react";
import { useLayoutTokens } from "../../motion/provider";
import { Tabs as UITabs } from "../../ui/navigation";
import { Dialog } from "../../ui/overlays";
import { Card as UICard, Separator } from "../../ui/surfaces";
import { useControl, type ContentProps } from "./binding";
import { referenceKeys, useChildren, type ChildrenProps, type LayoutProps } from "./children";
import { Feedback } from "./feedback";

const justification = {
  start: "flex-start", center: "center", end: "flex-end", stretch: "stretch",
  spaceBetween: "space-between", spaceAround: "space-around", spaceEvenly: "space-evenly",
};

export interface FlexProps extends ChildrenProps {
  justify?: keyof typeof justification;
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

function Flex(props: FlexProps & { direction: "row" | "column" }) {
  const { direction, gap, align = "stretch", justify = "start", surface } = props;
  const children = useChildren(props);
  const control = useControl(props);
  const { a2ui } = useLayoutTokens();
  const style = {
    display: "flex", minWidth: 0, flexDirection: direction, alignItems: align, justifyContent: justification[justify],
    "--oc-layout-gap": gap === undefined ? undefined : String(gap) + "px", gap: "var(--oc-layout-gap, .75rem)",
  };
  return (
    <Group>
      <div style={style} data-slot={"oc-" + direction} role="group" {...control.aria}>
        <AnimatePresence initial={false}>
          {Array.from({ length: children.count }, (_, index) => {
            const child = surface?.getComponent(children.id(index));
            const weight = child?.["@weight"] ?? child?.weight;
            const grow = typeof weight === "number" && weight >= 0 ? weight : Number(justify === "stretch");
            return (
              <m.div key={children.key(index)} layout={a2ui.initial !== false && "position"} {...a2ui}
                style={{ minWidth: 0, minHeight: 0, flexGrow: grow }}>
                {children.render(index)}
              </m.div>
            );
          })}
        </AnimatePresence>
      </div>
      <Feedback {...control} />
    </Group>
  );
}

export function Row(props: FlexProps) {
  return <Flex {...props} direction="row" />;
}

export function Column(props: FlexProps) {
  return <Flex {...props} direction="column" />;
}

export interface CardProps extends LayoutProps {
  child: string;
}

export function Card(props: CardProps) {
  const control = useControl(props);
  return <UICard role="group" {...control.aria}>
    {props.renderChild(props.child, props.template)}
    <Feedback {...control} />
  </UICard>;
}

export interface DividerProps extends ContentProps {
  axis?: "horizontal" | "vertical";
}

export function Divider(props: DividerProps) {
  const control = useControl(props);
  return <><Separator {...control.aria} orientation={props.axis ?? "horizontal"} decorative={false} />
    <Feedback {...control} /></>;
}

export interface TabsProps extends LayoutProps {
  tabs: readonly { title: string; child: string }[];
}

export function Tabs(props: TabsProps) {
  const { tabs, renderChild, template } = props;
  const control = useControl(props);
  const [selected, select] = useState<string>();
  const { tab } = useLayoutTokens();
  const keys = referenceKeys(tabs.map(item => item.child));
  const active = selected && keys.includes(selected) ? selected : keys[0];
  if (active === undefined) return null;
  return (
    <Group>
      <UITabs data-catalog-tabs="" role="group" {...control.aria} label={control.aria["aria-label"] ?? "Tabs"} value={active} onValueChange={select}
        items={tabs.map(({ title, child }, index) => ({
          value: keys[index] as string,
          title: <>
            {title}
            {active === keys[index] && <m.span layoutId="active" transition={tab.transition}
              aria-hidden="true" data-slot="oc-tab-indicator" />}
          </>,
          content: renderChild(child, template),
        }))} />
      <Feedback {...control} />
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
  const [open, setOpen] = useState(false);
  const { a2ui } = useLayoutTokens();
  const opener = renderChild(trigger, template);
  const button = isValidElement(opener) && (opener.type === "button" || surface?.getComponent(trigger)?.component === "Button");
  const dialog = (
    <Dialog title={title ?? control.aria["aria-label"] ?? "Details"} open={open && !control.aria.inert} onOpenChange={setOpen}
      trigger={opener} asChild={triggerAsChild ?? button}>
      {open && <LazyMotion features={domMax} strict>
        <m.div {...a2ui}>{renderChild(content, template)}</m.div>
      </LazyMotion>}
    </Dialog>
  );
  return props["@accessibility"] || props["@checks"] ? (
    <div role="group" {...control.aria}>{dialog}<Feedback {...control} /></div>
  ) : dialog;
}
