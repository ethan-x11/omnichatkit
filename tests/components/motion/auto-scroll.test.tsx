import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AutoScroll, OmniMotionProvider, RunningStatus, useOmniMotion } from "../../../src/motion";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const jump = () => screen.queryByRole("button", { name: "Jump to latest" });

function setup() {
  let height = 500;
  let frame: FrameRequestCallback | undefined;
  let resize: () => void = () => {};
  let intersect: () => void = () => {};
  const disconnect = vi.fn();
  const observe = vi.fn();
  const request = vi.fn((callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { resize = callback; }
    observe = vi.fn();
    disconnect = disconnect;
  });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void, options: IntersectionObserverInit) {
      expect(options.rootMargin).toBe("0px 0px 48px");
      intersect = () => { callback([{ isIntersecting: true }]); };
    }
    observe = observe;
    disconnect = disconnect;
  });
  const view = render(
    <OmniMotionProvider>
      <AutoScroll aria-label="Messages"><div>Example message</div></AutoScroll>
    </OmniMotionProvider>,
  );
  const list = screen.getByRole("region", { name: "Messages" });
  Object.defineProperties(list, {
    clientHeight: { value: 100, configurable: true },
    scrollHeight: { get: () => height },
  });
  function flush() {
    const pending = frame;
    frame = undefined;
    act(() => { pending?.(0); });
  }
  function grow() {
    height += 100;
    act(resize);
  }
  flush();
  return { list, grow, intersect, flush, request, observe, disconnect, ...view };
}

test("follows size changes once per frame and releases observers and frames on unmount", () => {
  const { list, grow, flush, request, observe, disconnect, unmount } = setup();
  expect(list.scrollTop).toBe(400);
  expect(observe).toHaveBeenCalledOnce();
  request.mockClear();
  grow();
  grow();
  expect(request).toHaveBeenCalledOnce();
  expect(list.scrollTop).toBe(400);
  flush();
  expect(list.scrollTop).toBe(600);
  grow();
  unmount();
  expect(disconnect).toHaveBeenCalledTimes(2);
  flush();
  expect(list.scrollTop).toBe(600);
});

test.each([
  ["wheel", (list: HTMLElement) => fireEvent.wheel(list, { deltaY: -1 })],
  ["touch", (list: HTMLElement) => {
    fireEvent.touchStart(list, { touches: [{ clientY: 10 }] });
    fireEvent.touchMove(list, { touches: [{ clientY: 25 }] });
  }],
  ...["ArrowUp", "PageUp", "Home", " "].map(key =>
    [key, (list: HTMLElement) => fireEvent.keyDown(list, { key, shiftKey: key === " " })] as const),
] as const)("%s pauses before the next frame even if the anchor remains visible", (_, pause) => {
  const { list, grow, flush, intersect } = setup();
  grow();
  pause(list);
  expect(jump()).toBeTruthy();
  act(intersect);
  grow();
  flush();
  expect(list.scrollTop).toBe(400);
  fireEvent.click(screen.getByRole("button", { name: "Jump to latest" }));
  flush();
  expect(list.scrollTop).toBe(600);
  expect(document.activeElement).toBe(list);
  expect(jump()).toBeNull();
});

test("scrolling back toward the bottom reattaches at 48px but not at 49px", () => {
  const { list, grow, flush, intersect } = setup();
  fireEvent.scroll(list, { target: { scrollTop: 300 } });
  fireEvent.scroll(list, { target: { scrollTop: 351 } });
  act(intersect);
  expect(jump()).toBeTruthy();
  fireEvent.scroll(list, { target: { scrollTop: 352 } });
  expect(jump()).toBeNull();
  grow();
  flush();
  expect(list.scrollTop).toBe(500);
});

test("content moved by a resize does not count as the reader returning to the bottom", () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const { list, flush, grow } = setup();
  fireEvent.wheel(list, { deltaY: -10 });
  list.scrollTop = 100;
  fireEvent.scroll(list);
  // The larger viewport ends at the same place. The browser first cuts the position short, then puts it back.
  Object.defineProperty(list, "clientHeight", { value: 400, configurable: true });
  for (const top of [60, 100]) {
    list.scrollTop = top;
    fireEvent.scroll(list);
  }
  expect(jump()).not.toBeNull();
  Object.defineProperty(list, "clientHeight", { value: 100, configurable: true });
  fireEvent.scroll(list);
  grow();
  flush();
  expect(list.scrollTop).toBe(100);
  clock.mockReturnValue(1200);
  list.scrollTop = 500;
  fireEvent.scroll(list);
  expect(jump()).toBeNull();
  clock.mockRestore();
});

test("forward gestures and keystrokes in child controls do not interrupt streaming", () => {
  const { list, grow, flush } = setup();
  fireEvent.wheel(list, { deltaY: 1 });
  fireEvent.touchStart(list, { touches: [{ clientY: 50 }] });
  fireEvent.touchMove(list, { touches: [{ clientY: 25 }] });
  fireEvent.keyDown(screen.getByText("Example message"), { key: "Home" });
  grow();
  flush();
  expect(list.scrollTop).toBe(500);
  expect(jump()).toBeNull();
});

test("the browser clamping scrollTop after a content collapse keeps the viewport pinned", () => {
  const { list, grow, flush } = setup();
  Object.defineProperty(list, "clientHeight", { value: 200 });
  fireEvent.scroll(list, { target: { scrollTop: 300 } });
  grow();
  flush();
  expect(list.scrollTop).toBe(400);
});

test("reduced motion suppresses jump travel, preserves a readable status and updates mount policies", () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  const { list, rerender } = setup();
  function Content() {
    const { tokens } = useOmniMotion();
    return <div data-instant={tokens.message.initial === false}><RunningStatus /></div>;
  }
  const tree = (preset: "fluid" | "none") => (
    <OmniMotionProvider preset={preset}>
      <AutoScroll aria-label="Messages"><Content /></AutoScroll>
    </OmniMotionProvider>
  );
  rerender(tree("fluid"));
  fireEvent.keyDown(list, { key: "PageUp" });
  const status = screen.getByRole("status");
  expect(status.textContent).toBe("Running...");
  expect(status.dataset.motion).toBe("fluid");
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event("change"));
  });
  expect(status.dataset.motion).toBe("minimal");
  expect(status.parentElement?.dataset.instant).toBe("true");
  expect(jump()?.parentElement?.dataset.motion).toBe("none");
  rerender(tree("none"));
  expect(status.dataset.motion).toBe("none");
});
