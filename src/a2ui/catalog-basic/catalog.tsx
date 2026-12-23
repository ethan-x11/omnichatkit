import { createContext, createElement, useContext, type ComponentType } from "react";
import type { CatalogDefinition } from "../catalog-registry";
import { frozenCopy } from "../processor/snapshot";
import basic from "../schemas/v1_0/basic_catalog.json";
import type { Component } from "../validation";
import type { ControlProps } from "./binding";
import type { LayoutProps } from "./children";
import { AudioPlayer, Image, Text, Video } from "./content";
import { Button, CheckBox, ChoicePicker, DateTimeInput, Slider, TextField } from "./controls";
import { Icon } from "./icon";
import { Card, Column, Divider, Modal, Row, Tabs } from "./layout";
import { List } from "./list";

/** Supply trusted host callbacks separately from wire properties when rendering through CatalogRegistry. */
export const BasicCatalogContext = createContext<(
  Pick<ControlProps, "processor" | "surfaceId" | "template"> & Pick<LayoutProps, "surface" | "renderChild">
) | null>(null);

const schema = frozenCopy(basic);

const views = {
  Text, Image, Icon, Video, AudioPlayer, Row, Column, List, Card, Tabs, Divider, Modal,
  Button, TextField, CheckBox, ChoicePicker, Slider, DateTimeInput,
} satisfies Record<keyof typeof schema.components, ComponentType<never>>;

function Entry({ name, item }: { name: keyof typeof views; item: Readonly<Component> }) {
  const host = useContext(BasicCatalogContext);
  const definition = schema.components[name];
  const fields = "properties" in definition ? definition.properties : definition.allOf.find(part => part.properties)?.properties;
  const props = Object.fromEntries(Object.entries(item).filter(([key]) => fields && Object.hasOwn(fields, key)));
  return createElement(views[name] as ComponentType<Record<string, unknown>>, {
    ...props, id: item.id, "@accessibility": item["@accessibility"], "@checks": item["@checks"], ...host,
  });
}

const components = Object.fromEntries(Object.keys(views).map(key => [
  key, (item: Readonly<Component>) => <Entry name={key as keyof typeof views} item={item} />,
]));

export const basicCatalog: CatalogDefinition = Object.freeze({
  catalogId: schema.catalogId, schema, components: Object.freeze(components),
});
