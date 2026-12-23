import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { afterEach, expect, test } from "vitest";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../../src/a2ui";
import { BasicCatalogContext, Text, TextField, basicCatalog } from "../../../../src/a2ui/catalog-basic";

afterEach(cleanup);

function setup() {
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
  const surfaceId = "schedule";
  processor.process({ version: "1.0", createSurface: { surfaceId, dataModel: {
    stops: [{ name: "Summit", hidden: false, value: "A" }, { name: "Lake", hidden: true, value: "B" }],
  } } });
  const surface = processor.getSurface(surfaceId);
  if (!surface) throw new Error("Missing schedule");
  return { processor, surfaceId, surface };
}

const access = {
  label: { "@path": "name" }, hidden: { "@path": "hidden" }, live: "assertive" as const,
  description: { "@path": "value" },
};

test("server markup uses scoped accessibility paths before effects run", () => {
  const props = setup();
  const field = (index: number) => html(<TextField {...props} template={{ path: "/stops", index }}
    label="Stop" value={{ "@path": "value" }} {...{ "@accessibility": access }} />);
  expect(field(0)).toContain('aria-label="Summit"');
  expect(field(0)).toContain('aria-description="A"');
  expect(field(0)).toContain('aria-live="assertive"');
  expect(field(0)).not.toContain("inert");
  expect(field(1)).toContain('aria-label="Lake"');
  expect(field(1)).toContain('aria-hidden="true"');
  expect(field(1)).toContain("inert");
});

test("computed names and descriptions follow the surface while checks are linked per instance", async () => {
  const props = setup();
  const format = (value: string) => ({ "@call": "formatString", args: { value } });
  const bindings = {
    "@accessibility": { label: format("Stop ${/stops/0/name}"), description: format("Platform ${/stops/0/value}"),
      hidden: { "@call": "not", args: { value: { "@path": "/stops/1/hidden" } } } },
    "@checks": [{ condition: { "@path": "/stops/0/hidden" }, message: "Review" }],
  };
  render(<><Text {...props} text="One" {...bindings} /><Text {...props} text="Two" {...bindings} /></>);
  const groups = await screen.findAllByRole("group", { name: "Stop Summit" });
  expect(groups[0]?.getAttribute("aria-description")).toBe("Platform A");
  const errors = screen.getAllByRole("alert");
  expect(errors[0]?.id).not.toBe(errors[1]?.id);
  expect(groups.map(group => group.getAttribute("aria-describedby"))).toEqual(errors.map(error => error.id));
  act(() => { props.surface.model.update({ path: "/stops/0/name", value: "River" }); });
  await waitFor(() => { expect(screen.getAllByRole("group", { name: "Stop River" })).toHaveLength(2); });
});

test("registry adapters keep callbacks and host configuration out of wire data", () => {
  const props = setup();
  const item = { component: "Card", id: "card", child: "station", renderChild: "invalid", processor: "invalid" };
  const card = basicCatalog.components.Card?.(item) as ReactNode;
  const result = html(<BasicCatalogContext value={{ ...props, renderChild: id => "Rendered " + id }}>{card}</BasicCatalogContext>);
  expect(result).toContain("Rendered station");
  const media = basicCatalog.components.Image?.({ id: "image", component: "Image", url: "data:image/svg+xml,x", allowSvg: true });
  expect(html(media as ReactNode)).toBe("");
  expect(() => html(<Text text="Hi" {...{ "@checks": [{ condition: { "@path": "/missing" } }] }} />)).toThrow(/surface/i);
});
