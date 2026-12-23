import { act, renderHook } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { useA2UICatalog, useA2UISurface } from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { basicCatalog } from "../../../src/a2ui/catalog-basic";

const create = (surfaceId: string) => ({ version: "1.0", createSurface: { surfaceId, dataModel: { city: "Paris" } } });

test("surface snapshots follow graph and model commits, deletion, reuse and instance changes", () => {
  const first = new A2UIMessageProcessor();
  const second = new A2UIMessageProcessor();
  const view = renderHook(({ processor, id }) => useA2UISurface(processor, id),
    { initialProps: { processor: first, id: "a" } });
  expect(view.result.current).toBeUndefined();
  act(() => { first.process(create("a")); });
  const original = view.result.current;
  expect(original?.dataModel.city).toBe("Paris");
  act(() => { first.process(create("b")); });
  expect(view.result.current).toBe(original);
  act(() => { first.process({ version: "1.0", updateComponents: {
    surfaceId: "a", components: [{ id: "root", component: "Text", text: "A" }],
  } }); });
  expect(view.result.current?.surface.root?.text).toBe("A");
  act(() => { first.getSurface("a")?.model.update({ path: "/city", value: "Kyoto" }); });
  expect(view.result.current?.dataModel.city).toBe("Kyoto");
  expect(original?.dataModel.city).toBe("Paris");
  act(() => { first.process({ version: "1.0", deleteSurface: { surfaceId: "a" } }); });
  expect(view.result.current).toBeUndefined();
  act(() => { first.process(create("a")); });
  expect(view.result.current?.surface).toBe(first.getSurface("a"));
  view.rerender({ processor: first, id: "b" });
  expect(view.result.current?.surface).toBe(first.getSurface("b"));
  view.rerender({ processor: second, id: "b" });
  expect(view.result.current).toBeUndefined();
  act(() => { second.process(create("b")); });
  expect(view.result.current?.surface).toBe(second.getSurface("b"));
});

test("catalog lookup follows late registration and unsubscribes when the registry changes", () => {
  const first = new CatalogRegistry();
  const second = new CatalogRegistry([basicCatalog]);
  const off = vi.fn();
  const subscribe = first.subscribe.bind(first);
  vi.spyOn(first, "subscribe").mockImplementation((id, notify) => {
    const unsubscribe = subscribe(id, notify);
    return () => { unsubscribe(); off(); };
  });
  const view = renderHook((registry: CatalogRegistry) => useA2UICatalog(registry), { initialProps: first });
  expect(view.result.current).toBeUndefined();
  act(() => { first.register(basicCatalog); });
  expect(view.result.current).toBe(first.get(basicCatalog.catalogId));
  view.rerender(second);
  expect(off).toHaveBeenCalledOnce();
  expect(view.result.current).toBe(second.get(basicCatalog.catalogId));
});

test("headless consumers can render existing model and catalog snapshots on the server", () => {
  const registry = new CatalogRegistry([basicCatalog]);
  const processor = new A2UIMessageProcessor({ registry });
  processor.process(create("a"));
  function Summary() {
    const item = useA2UISurface(processor, "a");
    const catalog = useA2UICatalog(registry, item?.surface.catalogId);
    const city = item?.dataModel.city;
    return catalog?.components.Text && typeof city === "string" && city;
  }
  expect(renderToStaticMarkup(<Summary />)).toBe("Paris");
});
