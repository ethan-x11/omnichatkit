import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { Dialog, Drawer, Popover, Sheet, Tooltip } from "../../../src/ui";
import { mockTopLayer } from "./top-layer";

mockTopLayer();

test.each([Dialog, Sheet, Drawer])("%s labels the modal, forwards refs and returns focus", async Component => {
  const user = userEvent.setup();
  const panel = createRef<HTMLDialogElement>();
  const trigger = createRef<HTMLButtonElement>();
  const change = vi.fn();
  render(
    <Component asChild trigger={<button ref={trigger}>Details</button>} ref={panel}
      title="Trip" description="Your itinerary" onOpenChange={change}>
      <input aria-label="Name" />
    </Component>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Details" }));
  const dialog = screen.getByRole("dialog", { name: "Trip", description: "Your itinerary" });
  expect(panel.current).toBe(dialog);
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(trigger.current?.getAttribute("aria-controls")).toBe(dialog.id);
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger.current);
  expect(change.mock.calls).toEqual([[true], [false]]);
  await user.click(screen.getByText("Details"));
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(panel.current).toBeNull();
  expect(document.activeElement).toBe(trigger.current);
});

test("controlled sheet waits for the owner, and a cancelled trigger does not open it", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const view = (open: boolean) => (
    <Sheet trigger="View" side="left" title="Trip" open={open} onOpenChange={change}>Details</Sheet>
  );
  const { rerender } = render(view(false));
  await user.click(screen.getByText("View"));
  expect(change).toHaveBeenCalledExactlyOnceWith(true);
  expect(screen.queryByRole("dialog")).toBeNull();
  rerender(view(true));
  const panel = screen.getByRole("dialog");
  expect(panel.dataset.side).toBe("left");
  await user.keyboard("{Escape}");
  expect(change).toHaveBeenLastCalledWith(false);
  expect(panel.isConnected).toBe(true);
  rerender(view(false));
  expect(screen.queryByRole("dialog")).toBeNull();
  rerender(<Dialog title="Trip" trigger={<button onClick={event => { event.preventDefault(); }}>Stop</button>} asChild />);
  await user.click(screen.getByText("Stop"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("popover is nonmodal, dismisses outside and restores focus on Escape", async () => {
  const user = userEvent.setup();
  render(<><Popover title="Seat" trigger="Options"><button>Window</button></Popover><button>Outside</button></>);
  const trigger = screen.getByText("Options");
  await user.click(trigger);
  const popup = screen.getByRole("dialog", { name: "Seat" });
  expect(popup.hasAttribute("aria-modal")).toBe(false);
  expect(popup.contains(document.activeElement)).toBe(true);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(trigger);
  await user.click(trigger);
  await user.click(screen.getByText("Outside"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(screen.getByText("Outside"));
});

test("tooltip describes the trigger on focus and dismisses without stealing focus", async () => {
  const user = userEvent.setup();
  render(<Tooltip trigger="Info">Board early</Tooltip>);
  await user.tab();
  const trigger = screen.getByRole("button", { name: "Info", description: "Board early" });
  expect(trigger.getAttribute("aria-describedby")).toBe(screen.getByRole("tooltip").id);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("tooltip")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

test("closed overlays render only triggers on the server", () => {
  const html = renderToStaticMarkup(<Drawer title="Trip" trigger="Show">Details</Drawer>);
  expect(html).toContain("Show");
  expect(html).not.toContain("Details");
});
