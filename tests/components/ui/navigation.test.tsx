import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { Collapsible, Command, DropdownMenu, ScrollArea, Tabs } from "../../../src/ui";
import { mockTopLayer } from "./top-layer";

mockTopLayer();

const tabs = [
  { value: "a", title: "Trip", content: <input aria-label="Passenger" /> },
  { value: "b", title: "Unavailable", disabled: true, content: "Later" },
  { value: "c", title: "Stops", content: "Tokyo" },
];
const actions = [
  { value: "save", label: "Save", keywords: ["bookmark"] },
  { value: "edit", label: "Edit", disabled: true },
  { value: "share", label: "Share" },
];

test("tabs have one tab stop, skip disabled tabs and retain panel state across reordering", async () => {
  const user = userEvent.setup();
  const ref = createRef<HTMLDivElement>();
  const view = (items: typeof tabs) => <Tabs asChild ref={ref} label="Journey" items={items}><div className="host" /></Tabs>;
  const { rerender } = render(view(tabs));
  expect(ref.current?.dataset.slot).toBe("oc-tabs");
  expect(ref.current?.className).toContain("host");
  await user.type(screen.getByRole("textbox"), "Aiko");
  const first = screen.getByRole("tab", { name: "Trip" });
  const last = screen.getByRole("tab", { name: "Stops" });
  first.focus();
  await user.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(last);
  expect(screen.getByRole("tabpanel").id).toBe(last.getAttribute("aria-controls"));
  expect(screen.getAllByRole("tab").map(tab => tab.tabIndex)).toEqual([-1, -1, 0]);
  rerender(view([...tabs].reverse()));
  expect(screen.getByRole("tab", { selected: true })).toBe(last);
  await user.keyboard("{ArrowLeft}");
  expect(document.activeElement).toBe(first);
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Aiko");
  rerender(view(tabs.slice(1)));
  expect(screen.getByRole("tab", { selected: true })).toBe(last);
});

test("controlled tabs request selection and reject duplicate keys", async () => {
  const change = vi.fn();
  render(<Tabs items={tabs} label="Trip" value="a" onValueChange={change} />);
  await userEvent.setup().click(screen.getByText("Stops"));
  expect(change).toHaveBeenCalledExactlyOnceWith("c");
  expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Trip");
  expect(() => renderToStaticMarkup(<Tabs label="Trip" items={[...tabs, ...tabs]} />)).toThrow(/duplicate/i);
});

test("collapsible composes a trigger and preserves hidden content", async () => {
  const user = userEvent.setup();
  const ref = createRef<HTMLButtonElement>();
  const change = vi.fn();
  render(<Collapsible asChild ref={ref} trigger={<button>Details</button>} onOpenChange={change}>
    <input aria-label="Notes" />
  </Collapsible>);
  const toggle = screen.getByRole("button");
  expect(toggle).toBe(ref.current);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("textbox")).toBeNull();
  await user.click(toggle);
  await user.type(screen.getByRole("textbox"), "Exit");
  toggle.focus();
  await user.keyboard(" {Enter}");
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("Exit");
  expect(change.mock.calls).toEqual([[true], [false], [true]]);
});

test("command filters labels and keywords, moves focus and prevents disabled selection", async () => {
  const user = userEvent.setup();
  const select = vi.fn();
  render(<Command label="Actions" items={actions} onSelect={select} empty="No matches" />);
  const search = screen.getByRole("searchbox");
  await user.type(search, "BOOK{Enter}");
  expect(select).toHaveBeenCalledExactlyOnceWith("save");
  await user.clear(search);
  await user.type(search, "edit{Enter}");
  expect(select).toHaveBeenCalledTimes(1);
  await user.type(search, "x");
  expect(screen.getByRole("status").textContent).toBe("No matches");
  await user.keyboard("{Escape}{ArrowDown}{ArrowDown}");
  expect(document.activeElement).toBe(screen.getByRole("option", { name: "Share" }));
  expect(screen.getAllByRole("option").map(option => option.tabIndex)).toEqual([-1, -1, 0]);
  await user.keyboard("{Enter}{Escape}");
  expect(select).toHaveBeenLastCalledWith("share");
  expect(document.activeElement).toBe(search);
});

test("menu opens at either end, wraps, supports typeahead and returns focus", async () => {
  const user = userEvent.setup();
  const select = vi.fn();
  render(<DropdownMenu asChild trigger={<button>More</button>} items={actions} onSelect={select} />);
  const trigger = screen.getByRole("button");
  trigger.focus();
  await user.keyboard("{ArrowUp}");
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Share" }));
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Save" }));
  await user.keyboard("sh");
  expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Share" }));
  await user.keyboard("{Enter}");
  expect(select).toHaveBeenCalledExactlyOnceWith("share");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger);
  await user.keyboard("{ArrowDown}{End}{Home}{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test("scroll area exposes a focusable labelled viewport and forwards its ref", () => {
  const ref = createRef<HTMLDivElement>();
  render(<ScrollArea ref={ref} orientation="horizontal" aria-label="Stations" asChild><div>Kyoto</div></ScrollArea>);
  const area = screen.getByRole("region", { name: "Stations" });
  expect(area).toBe(ref.current);
  expect(area.tabIndex).toBe(0);
  expect(area.dataset.orientation).toBe("horizontal");
  expect(area.dataset.slot).toBe("oc-scroll-area");
});
