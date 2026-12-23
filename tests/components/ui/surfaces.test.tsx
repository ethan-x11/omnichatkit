import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import {
  Alert, Avatar, AvatarFallback, AvatarImage, Badge, Card, Separator, Skeleton, ThemeScope, Toast,
} from "../../../src/ui";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("cards track ancestors, reset at new theme roots and preserve the slotted node", () => {
  const ref = createRef<HTMLDivElement>();
  const { container } = render(
    <Card asChild ref={ref} style={{ padding: 8 }}>
      <div className="host">
        <aside><Card><Card /></Card></aside>
        <Card />
        <ThemeScope theme="dark"><Card /></ThemeScope>
      </div>
    </Card>,
  );
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-slot="oc-card"]'));
  expect(cards.map(card => card.style.getPropertyValue("--oc-card-depth"))).toEqual(["0", "1", "2", "1", "0"]);
  expect(ref.current).toBe(container.firstElementChild);
  expect(ref.current?.className).toContain("host");
  expect(ref.current?.style.padding).toBe("8px");
});

test("surface slots preserve semantics, native attributes, events and decorative states", () => {
  const click = vi.fn();
  const { container } = render(
    <>
      <Badge asChild variant="success" onClick={click}><button>Ready</button></Badge>
      <Separator orientation="vertical" />
      <Separator decorative />
      <Skeleton />
      <Avatar><AvatarImage src="/missing.png" alt="Aiko" /><AvatarFallback>AT</AvatarFallback></Avatar>
      <Alert variant="destructive">Failed</Alert>
    </>,
  );
  screen.getByRole("button").click();
  expect(click).toHaveBeenCalledOnce();
  expect(screen.getByRole("separator").getAttribute("aria-orientation")).toBe("vertical");
  expect(screen.getByRole("alert").textContent).toBe("Failed");
  expect(screen.getByText("AT").dataset.slot).toBe("oc-avatar-fallback");
  expect(container.querySelector('[data-slot="oc-skeleton"]')?.getAttribute("aria-hidden")).toBe("true");
  expect(Array.from(container.children, node => node.getAttribute("data-slot"))).toEqual([
    "oc-badge", "oc-separator", "oc-separator", "oc-skeleton", "oc-avatar", "oc-alert",
  ]);
});

test("toast timers pause while hovered or focused, resume and clean up on unmount", async () => {
  vi.useFakeTimers();
  const change = vi.fn();
  const { unmount } = render(<Toast duration={1000} onOpenChange={change}>Saved</Toast>);
  const toast = screen.getByRole("status");
  const close = screen.getByRole("button", { name: "Dismiss notification" });
  fireEvent.mouseEnter(toast);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(change).not.toHaveBeenCalled();
  fireEvent.focus(close);
  fireEvent.mouseLeave(toast);
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(change).not.toHaveBeenCalled();
  fireEvent.blur(close);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  expect(screen.queryByRole("status")).toBeNull();
  unmount();
  const second = render(<Toast duration={200} onOpenChange={change}>Hello</Toast>);
  second.unmount();
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(change).toHaveBeenCalledTimes(1);
});

test("controlled toasts support persistent messages, Escape and a custom dismiss label", async () => {
  vi.useFakeTimers();
  const change = vi.fn();
  const view = (open: boolean) => (
    <Toast asChild open={open} onOpenChange={change} duration={0} dismissLabel="Close">
      <div className="notice">Updated</div>
    </Toast>
  );
  const { rerender } = render(view(false));
  expect(screen.queryByRole("status")).toBeNull();
  rerender(view(true));
  expect(screen.getByRole("status").classList.contains("notice")).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
  expect(change).not.toHaveBeenCalled();
  const close = screen.getByRole("button", { name: "Close" });
  fireEvent.keyDown(close, { key: "Escape" });
  expect(change).toHaveBeenCalledExactlyOnceWith(false);
  fireEvent.click(close);
  expect(change).toHaveBeenCalledTimes(2);
  rerender(view(false));
  expect(screen.queryByRole("status")).toBeNull();
});

test("invalid toast durations fail before scheduling a timer", () => {
  for (const duration of [-1, NaN, Infinity, 2 ** 31]) {
    expect(() => renderToStaticMarkup(<Toast duration={duration}>Notice</Toast>)).toThrow(RangeError);
  }
});
