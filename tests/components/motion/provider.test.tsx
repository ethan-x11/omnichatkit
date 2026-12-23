import { act, cleanup, render, screen } from "@testing-library/react";
import { LayoutGroupContext, MotionConfigContext, motion } from "motion/react";
import { useContext } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { OmniMotionProvider, useOmniMotion } from "../../../src/motion";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe() {
  const { instanceId, preset, reducedMotion } = useOmniMotion();
  const group = useContext(LayoutGroupContext);
  const policy = useContext(MotionConfigContext);
  return (
    <output data-id={instanceId} data-group={group.id} data-policy={policy.reducedMotion}>
      {preset} {reducedMotion ? "reduced" : "standard"}
    </output>
  );
}

test("server rendering supplies the configured layout scope and user motion policy", () => {
  const html = renderToString(<OmniMotionProvider instanceId="trip"><Probe /></OmniMotionProvider>);
  expect(html).toContain('data-group="trip"');
  expect(html).toContain('data-policy="user"');
  expect(html).toContain("fluid");
});

test("generated IDs stay distinct and stable across hydration and preset changes", () => {
  const tree = (preset: "fluid" | "minimal") => <>
    <OmniMotionProvider preset={preset}><Probe /></OmniMotionProvider>
    <OmniMotionProvider><Probe /></OmniMotionProvider>
  </>;
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(tree("fluid"));
  const ids = Array.from(container.querySelectorAll("output"), el => el.dataset.id);
  expect(ids[0]).toBeTruthy();
  expect(ids[1]).toBeTruthy();
  expect(ids[0]).not.toBe(ids[1]);
  const { rerender } = render(tree("fluid"), { container, hydrate: true });
  rerender(tree("minimal"));
  expect(screen.getAllByRole("status").map(el => el.dataset.group)).toEqual(ids);
  expect(screen.getAllByRole("status").map(el => el.textContent)).toEqual(["minimal standard", "fluid standard"]);
});

test("nested providers own independent layout groups, including after an instance change", () => {
  const tree = (id: string) => (
    <OmniMotionProvider instanceId="outer" preset="none">
      <Probe />
      <OmniMotionProvider instanceId={id} preset="snappy"><Probe /></OmniMotionProvider>
    </OmniMotionProvider>
  );
  const { rerender } = render(tree("inner"));
  expect(screen.getByText("none standard").dataset.group).toBe("outer");
  expect(screen.getByText("snappy standard").dataset.group).toBe("inner");
  rerender(tree("updated"));
  expect(screen.getByText("snappy standard").dataset.group).toBe("updated");
});

test("reports live system preference changes and unsubscribes on unmount", () => {
  const media = Object.assign(new EventTarget(), { matches: true });
  const remove = vi.spyOn(media, "removeEventListener");
  const matchMedia = vi.fn(() => media);
  vi.stubGlobal("matchMedia", matchMedia);
  const { unmount } = render(<OmniMotionProvider><Probe /></OmniMotionProvider>);
  expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
  expect(screen.getByRole("status").textContent).toBe("fluid reduced");
  act(() => {
    media.matches = false;
    media.dispatchEvent(new Event("change"));
  });
  expect(screen.getByRole("status").textContent).toBe("fluid standard");
  unmount();
  expect(remove).toHaveBeenCalledWith("change", expect.any(Function));
});

test("strict LazyMotion rejects components that import the full feature bundle", () => {
  expect(() => render(<OmniMotionProvider><motion.div /></OmniMotionProvider>)).toThrow(/LazyMotion/);
});

test("invalid scopes, unknown presets and missing providers give actionable errors", () => {
  expect(() => renderToString(<Probe />)).toThrow(/OmniMotionProvider/);
  expect(() => renderToString(<OmniMotionProvider instanceId=" " />)).toThrow(/instanceId/);
  // @ts-expect-error Exercise an untyped host passing an invalid preset.
  expect(() => renderToString(<OmniMotionProvider preset="unknown" />)).toThrow(/preset/);
});
