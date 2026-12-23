import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { A2UICanvas } from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry } from "../../../src/a2ui";
import { basicCatalog } from "../../../src/a2ui/catalog-basic";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

const catalogId = "urn:test:tickets";
const surfaceId = "ticket";
const root = { id: "root", component: "Text", text: "Ticket ready" };
const broken = { id: "root", component: "Ticket", "@catalogId": catalogId };
const tabs = [{ surfaceId, title: "Trip" }, { surfaceId: "other", title: "Notes" }];

function setup() {
  const ticket = vi.fn<() => string>(() => {
    throw new TypeError("private passenger data");
  });
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog, {
    catalogId, schema: { components: { Ticket: {} } }, components: { Ticket: ticket },
  }]) });
  const create = (components: unknown[]) => {
    expect(processor.process({ version: "1.0", createSurface: {
      surfaceId, ...(components.length && { components }), dataModel: { passenger: "Sam" },
    } })).toBe(true);
  };
  const update = (components: unknown[]) => {
    expect(processor.process({ version: "1.0", updateComponents: { surfaceId, components } })).toBe(true);
  };
  return { processor, create, update, ticket, surfaceId };
}

test("only a live surface without a root shows a structured loading state, including during SSR", () => {
  const { processor, create, update } = setup();
  const canvas = <A2UICanvas processor={processor} title="Trip" surfaceId={surfaceId} />;
  const { container } = render(canvas);
  expect(container.textContent).toBe("");
  act(() => { create([]); });
  const status = screen.getByRole("status", { name: "Loading Trip" });
  expect(status.getAttribute("aria-busy")).toBe("true");
  expect(status.querySelectorAll('[data-slot="oc-skeleton"][aria-hidden="true"]').length).toBeGreaterThan(2);
  expect(renderToStaticMarkup(canvas)).toContain("oc-skeleton");
  act(() => { update([{ id: "label", component: "Text", text: "Unattached" }]); });
  expect(screen.getByRole("status")).toBe(status);
  expect(screen.queryByText("Unattached")).toBeNull();
  act(() => { update([root]); });
  expect(screen.getByText("Ticket ready")).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
  act(() => { processor.process({ version: "1.0", deleteSurface: { surfaceId } }); });
  expect(container.textContent).toBe("");
});

test("a failed dock preserves chat, hides private details and retries only the failed renderer", () => {
  const { processor, create, update, ticket } = setup();
  create([root]);
  const caught = vi.fn();
  const { container } = render(<A2UICanvas processor={processor} mode="docked" surfaceId={surfaceId} title="Trip">
    <input aria-label="Chat" />
  </A2UICanvas>, { onCaughtError: caught });
  const chat = screen.getByLabelText<HTMLInputElement>("Chat");
  fireEvent.change(chat, { target: { value: "Draft" } });
  act(() => { update([broken]); });
  expect(caught).toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("Trip");
  const inspect = screen.getByRole("button", { name: "Inspect error" });
  expect(inspect.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(inspect);
  expect(inspect.getAttribute("aria-expanded")).toBe("true");
  expect(container.textContent).toContain("TypeError");
  expect(container.textContent).not.toContain("private passenger data");
  expect(container.textContent).not.toContain("Sam");
  fireEvent.click(inspect);
  expect(screen.queryByText("TypeError")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Reload surface" }));
  expect(screen.getByRole("alert")).toBeTruthy();
  ticket.mockImplementation(() => "Recovered");
  fireEvent.click(screen.getByRole("button", { name: "Reload surface" }));
  expect(screen.getByText("Recovered")).toBeTruthy();
  expect(screen.getByLabelText("Chat")).toBe(chat);
  expect(chat.value).toBe("Draft");
  expect(processor.getSurface(surfaceId)?.model.read("/passenger")).toBe("Sam");
});

test("host retries handle errors and a late rejection cannot replace a repaired graph", async () => {
  const { processor, create, update } = setup();
  create([broken]);
  const reload = vi.fn(() => Promise.reject(new Error("stale")))
    .mockImplementationOnce(() => { throw new RangeError("private resource"); });
  const { container } = render(<A2UICanvas processor={processor} surfaceId={surfaceId}
    onReloadSurface={reload} />, { onCaughtError: vi.fn() });
  const retry = screen.getByRole<HTMLButtonElement>("button", { name: "Reload surface" });
  fireEvent.click(retry);
  expect(reload).toHaveBeenCalledWith(surfaceId);
  expect(screen.getByRole("alert").textContent).toContain("Could not reload");
  fireEvent.click(screen.getByRole("button", { name: "Inspect error" }));
  expect(container.textContent).toContain("RangeError");
  expect(container.textContent).not.toContain("private resource");
  fireEvent.click(retry);
  expect(retry.disabled).toBe(true);
  act(() => { update([root]); });
  await act(() => Promise.resolve());
  expect(screen.getByText("Ticket ready")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("an updated graph replaces a failed tab without resetting its sibling", () => {
  const { processor, create, update } = setup();
  create([broken]);
  expect(processor.process({ version: "1.0", createSurface: { surfaceId: "other", components: [
    { id: "root", component: "TextField", label: "Note", value: "" },
  ] } })).toBe(true);
  render(<A2UICanvas processor={processor} mode="tabs" surfaces={tabs} />, { onCaughtError: vi.fn() });
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Keep this" } });
  act(() => { update([root]); });
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Keep this");
  fireEvent.click(screen.getByRole("tab", { name: "Trip" }));
  expect(screen.getByText("Ticket ready")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a modal stays usable after a nested renderer throws an untrusted error name", () => {
  const { processor, create, ticket } = setup();
  ticket.mockImplementation(() => { throw Object.assign(new Error("untrusted text"), { name: "untrusted text" }); });
  create([{ id: "root", component: "Column", children: ["child"] }, { ...broken, id: "child" }]);
  render(<A2UICanvas processor={processor} mode="modal" title="Trip" surfaceId={surfaceId} />, { onCaughtError: vi.fn() });
  const trigger = screen.getByRole("button", { name: "Trip" });
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Inspect error" }));
  expect(dialog.textContent).not.toContain("untrusted text");
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
});
