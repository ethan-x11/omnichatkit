import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { BasicCatalogContext, basicCatalog, Text } from "../../../src/a2ui/catalog-basic";
import type { ReactNode } from "react";
import schema from "../../../src/a2ui/schemas/v1_0/basic_catalog.json";

afterEach(cleanup);

const samples = {
  Text: { text: "Hello" }, Image: { url: "/sample.jpg" }, Icon: { name: "call" },
  Video: { url: "/sample.webm" }, AudioPlayer: { url: "/sample.wav" },
  Row: { children: ["child"] }, Column: { children: [] }, List: { children: ["child"] },
  Card: { child: "child" }, Divider: {}, Tabs: { tabs: [{ title: "Details", child: "child" }] },
  Modal: { trigger: "open", content: "child" },
  Button: { child: "child", action: { event: { name: "save" } } },
  CheckBox: { label: "Enable", value: true }, TextField: { label: "Name", value: "" },
  Slider: { max: 10, value: 2 }, DateTimeInput: { enableDate: true, value: "2026-12-23" },
  ChoicePicker: { label: "Choices", options: [{ label: "One", value: "1" }], value: [] },
};

test.each(Object.entries(samples))("%s exposes the current name, live mode, visibility and linked validation", async (component, sample) => {
  const registry = new CatalogRegistry([basicCatalog]);
  const processor = new A2UIMessageProcessor({ registry });
  const surfaceId = "s";
  const item = { component, id: "root", ...sample,
    "@accessibility": { label: { "@path": "/name" }, live: "polite" as const, hidden: { "@path": "/hidden" } },
    "@checks": [{ condition: { "@path": "/ok" }, message: "Check this item" }],
  };
  expect(processor.process({ version: "1.0", createSurface: { surfaceId,
    dataModel: { name: "A label", ok: false, hidden: false }, components: [item],
  } })).toBe(true);
  const surface = processor.getSurface(surfaceId);
  const renderer = processor.resolveComponent(surfaceId, "root");
  if (!surface || !renderer) throw new Error("Missing catalog renderer");
  const { container } = render(<BasicCatalogContext value={{ processor, surfaceId, renderChild: id => id }}>
    {renderer(item) as ReactNode}
  </BasicCatalogContext>);
  const error = await screen.findByRole("alert");
  const target = container.querySelector('[aria-live="polite"]');
  expect(target?.getAttribute("aria-label")).toBe("A label");
  expect(target?.getAttribute("aria-invalid")).toBe("true");
  expect(target?.getAttribute("aria-describedby")).toBe(error.id);
  expect(error.textContent).toBe("Check this item");
  act(() => { surface.model.update({ value: { name: "Updated", ok: true, hidden: true } }); });
  await waitFor(() => { expect(target?.getAttribute("aria-hidden")).toBe("true"); });
  if (component !== "Icon") expect(target?.hasAttribute("inert")).toBe(true);
  expect(target?.getAttribute("aria-label")).toBe("Updated");
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(target?.hasAttribute("aria-invalid")).toBe(false);
  expect(target?.hasAttribute("aria-describedby")).toBe(false);
});

test("the registry advertises all local Basic component and function definitions", () => {
  const registry = new CatalogRegistry([basicCatalog]);
  expect(Object.keys(basicCatalog.components).sort()).toEqual(Object.keys(schema.components).sort());
  expect(Object.isFrozen(basicCatalog.schema.components)).toBe(true);
  expect(registry.getRendererCapabilities({ includeInlineCatalogs: true })["1.0"].inlineCatalogs).toEqual([schema]);
});

test("unbound dynamic accessibility expressions require a processor", () => {
  expect(() => render(<Text text="Hi" {...{ "@accessibility": { label: { "@path": "/name" } } }} />)).toThrow(/surface/i);
});
