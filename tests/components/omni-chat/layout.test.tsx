import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LayoutShell } from "../../../src";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "show", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
});
afterEach(() => {
  Reflect.deleteProperty(HTMLDialogElement.prototype, "show");
  vi.unstubAllGlobals();
});

function resize(width: number) {
  vi.stubGlobal("innerWidth", width);
  fireEvent(window, new Event("resize"));
}

test("embedded tabs preserve both panes when returning to split view", () => {
  resize(1024);
  render(<LayoutShell canvas={<input aria-label="Canvas draft" />}><input aria-label="Message" /></LayoutShell>);
  expect(screen.queryByRole("tablist")).toBeNull();
  const message = screen.getByLabelText("Message");
  const canvas = screen.getByLabelText("Canvas draft");
  resize(1023);
  fireEvent.keyDown(screen.getByRole("tab", { name: "Chat" }), { key: "ArrowRight" });
  expect(screen.getByRole("textbox")).toBe(canvas);
  resize(1024);
  expect(screen.getAllByRole("textbox")).toEqual([message, canvas]);
});

test.each(["drawer", "sheet", "inline-drawer", "inline-sheet", "floating"] as const)(
  "%s handles resizing while open, escape and draft recovery", mode => {
    resize(768);
    render(<LayoutShell mode={mode} host={<button>Host</button>}><input aria-label="Draft" /></LayoutShell>);
    const launch = () => screen.getByRole("button", { name: "Open Chat" });
    fireEvent.click(launch());
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe(String(mode === "drawer" || mode === "sheet"));
    fireEvent.change(screen.getByLabelText("Draft"), { target: { value: "Map" } });
    resize(767);
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(launch());
    fireEvent.click(launch());
    expect(screen.getByRole("textbox")).toBe(screen.getByDisplayValue("Map"));
  },
);

test("controlled shells report dismissal and maintain separate controls", () => {
  const change = vi.fn();
  render(<>
    <LayoutShell mode="sheet" title="Trip" open onOpenChange={change}>First</LayoutShell>
    <LayoutShell mode="floating" title="Help">Second</LayoutShell>
  </>);
  fireEvent.click(screen.getByRole("button", { name: "Close Trip" }));
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  expect(screen.getByRole("dialog", { name: "Trip" })).toBeDefined();
  expect(screen.queryByRole("dialog", { name: "Help" })).toBeNull();
});
