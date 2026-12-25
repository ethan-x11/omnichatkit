import { renderToStaticMarkup as html } from "react-dom/server";
import { expect, test } from "vitest";
import { SurfaceDataModel } from "../../../../src/a2ui";
import { Card, Column, Divider, List, Modal, Row, Tabs, type LayoutProps } from "../../../../src/a2ui/catalog-basic";

const renderChild: LayoutProps["renderChild"] = (id, scope) => <span>{id}/{scope?.index}</span>;
const surface = { model: new SurfaceDataModel({ stops: ["A", "B"] }), getComponent: () => undefined };
const template = { componentId: "stop", path: "/stops" };

test("server ChildList snapshots render static duplicates, templates and empty paths", () => {
  const row = html(<Row surface={surface} renderChild={renderChild} gap={4}>{template}</Row>);
  expect(row).toContain("stop/0");
  expect(row).toContain("stop/1");
  expect(row).toContain("--oc-layout-gap:4px");
  const contents = html(<Column renderChild={renderChild} justify="spaceEvenly">{["a", "b", "a"]}</Column>);
  expect(contents).toContain('data-justify="spaceEvenly"');
  expect(contents.match(/a\//gu)).toHaveLength(2);
  const nested = { template: { path: "/", index: 0 }, surface, renderChild };
  expect(html(<List {...nested}>{{ ...template, path: "" }}</List>)).not.toContain("listitem");
  expect(html(<List surface={surface} renderChild={renderChild}>{{ ...template, path: "/missing" }}</List>)).not.toContain("listitem");
  expect(() => html(<List renderChild={renderChild}>{template}</List>)).toThrow(/model/);
  expect(() => html(<List surface={surface} renderChild={renderChild}>{{ ...template, path: "relative" }}</List>)).toThrow(/Relative/);
});

test.each(["horizontal", "vertical"] as const)("server %s output mounts a bounded window with absolute positions", direction => {
  const model = new SurfaceDataModel({ stops: Array.from({ length: 500 }, (_, i) => i) });
  const result = html(<List direction={direction} surface={{ ...surface, model }} renderChild={renderChild}>{template}</List>);
  expect(result).toContain('aria-setsize="500"');
  expect(result).toContain('aria-posinset="1"');
  expect(result).not.toContain("stop/499");
  const small = html(<List direction={direction} renderChild={renderChild}>{["one", "two"]}</List>);
  expect(small).toContain("two/");
  expect(small).not.toContain("aria-setsize");
});

test("server markup contains the selected tab, nested card, separator and only the modal opener", () => {
  const tabs = [{ title: "Train", child: "info" }, { title: "Route", child: "route" }];
  const result = html(<>
    <Card child="inner" renderChild={() => <Card child="trip" renderChild={renderChild} />} />
    <Divider />
    <Tabs tabs={tabs} renderChild={renderChild} />
    <Modal trigger="open" content="private" renderChild={renderChild} />
  </>);
  expect(result).toContain("oc-tab-indicator");
  expect(result).toContain("--oc-card-depth:1");
  expect(result).toContain('role="separator"');
  expect(result).toContain("open/");
  expect(result).not.toContain("private/");
  expect(html(<Tabs tabs={[]} renderChild={renderChild} />)).toBe("");
});
