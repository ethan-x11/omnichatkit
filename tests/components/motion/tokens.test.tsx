import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { createMotionTokens, MotionAccordion, OmniMotionProvider, useOmniMotion } from "../../../src/motion";

afterEach(cleanup);

test.each([
  ["press", 520, 32, 0.8],
  ["morph", 460, 30, 0.7],
  ["drawer", 380, 36, 1],
  ["sheet", 380, 36, 1],
  ["floating", 340, 32, 1],
  ["canvas", 320, 34, 1],
  ["popover", 440, 34, 0.8],
  ["message", 360, 34, 0.9],
  ["tab", 420, 36, 0.9],
  ["a2ui", 380, 35, 0.9],
] as const)("%s uses the specified spring and only scales stiffness for snappy", (name, stiffness, damping, mass) => {
  for (const preset of ["fluid", "snappy"] as const) {
    expect(createMotionTokens(preset)[name].transition).toMatchObject({
      type: "spring", stiffness: stiffness * (preset === "snappy" ? 1.35 : 1), damping, mass,
    });
  }
});

test("composited targets and CSS timing follow the interaction table", () => {
  const tokens = createMotionTokens();
  expect(tokens.press.whileTap).toEqual({ scale: 0.97 });
  expect(tokens.morph.transition).toMatchObject({ opacity: { duration: 0.14 } });
  expect(tokens.backdrop.transition).toMatchObject({ duration: 0.18, ease: "easeOut" });
  expect(tokens.popover.initial).toEqual({ scale: 0.96, opacity: 0 });
  expect(tokens.message.initial).toEqual({ y: 8, opacity: 0 });
  expect(tokens.message.animate).toEqual({ y: 0, opacity: 1 });
  expect(tokens.a2ui.exit).toEqual({ scale: 0.98, opacity: 0 });
  expect(tokens.focus).toBe("opacity 120ms cubic-bezier(0.2, 0, 0, 1)");
  expect(tokens.accordion).toContain("grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1)");
});

test("minimal keeps only short fades and disables travel for layout targets", () => {
  const tokens = createMotionTokens("minimal");
  for (const key of ["drawer", "sheet", "canvas", "popover", "message", "a2ui", "morph", "backdrop"] as const) {
    expect(tokens[key].initial).toEqual({ opacity: 0 });
    expect(tokens[key].animate).toEqual({ opacity: 1 });
    expect(tokens[key].transition).toEqual({ duration: 0.12 });
  }
  expect(tokens.press.whileTap).toEqual({ opacity: 0.8 });
  expect(tokens.tab.transition).toEqual({ duration: 0 });
  expect(tokens.accordion).toBe("opacity 120ms");
});

test("reduced motion replaces slides with fades and renders messages and layout swaps instantly", () => {
  const tokens = createMotionTokens("snappy", true);
  for (const key of ["drawer", "sheet", "modal", "popover"] as const) {
    expect(tokens[key].initial).toEqual({ opacity: 0 });
    expect(tokens[key].animate).toEqual({ opacity: 1 });
    expect(tokens[key].exit).toEqual({ opacity: 0 });
    expect(tokens[key].transition).toEqual({ duration: 0.1 });
  }
  expect(tokens.floating.transition).toEqual({ duration: 0 });
  expect(tokens.tab.transition).toEqual({ duration: 0 });
  for (const key of ["message", "a2ui"] as const) {
    expect(tokens[key].initial).toBe(false);
    expect(tokens[key].animate).toEqual({ opacity: 1 });
    expect(tokens[key].transition).toEqual({ duration: 0 });
  }
  expect(tokens.accordion).not.toContain("grid-template-rows");
});

test.each([false, true])("none disables every transition even with reduced motion set to %s", reduced => {
  const { focus, accordion, ...tokens } = createMotionTokens("none", reduced);
  expect(focus).toBe("none");
  expect(accordion).toBe("none");
  for (const token of Object.values(tokens)) expect(token.transition).toEqual({ duration: 0 });
  expect(tokens.message.initial).toBe(false);
  expect(tokens.press.whileTap).toEqual({});
});

test("a preset change updates the provider and an interrupted accordion keeps its content mounted", () => {
  function Content() {
    const { tokens } = useOmniMotion();
    return <span>{tokens.focus}</span>;
  }
  const tree = (open: boolean, preset: "fluid" | "none") => (
    <OmniMotionProvider preset={preset}>
      <MotionAccordion open={open} id="details" role="region" aria-label="Details"><Content /></MotionAccordion>
    </OmniMotionProvider>
  );
  const { rerender } = render(tree(true, "fluid"));
  const panel = screen.getByRole("region", { name: "Details" });
  const content = screen.getByText(/opacity/);
  expect(panel.style.transition).toContain("220ms");
  rerender(tree(false, "fluid"));
  expect(panel.hasAttribute("inert")).toBe(true);
  expect(panel.getAttribute("aria-hidden")).toBe("true");
  rerender(tree(true, "none"));
  expect(panel.hasAttribute("inert")).toBe(false);
  expect(panel.style.transition).toBe("none");
  expect(screen.getByText("none")).toBe(content);
});
