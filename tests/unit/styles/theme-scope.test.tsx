import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test } from "vitest";
import { ThemeScope, type ThemeScopeProps } from "../../../src/ui";

afterEach(cleanup);

test("defaults to light and forwards native div attributes, children, styles and ref", () => {
  const ref = createRef<HTMLDivElement>();
  const { unmount } = render(
    <ThemeScope ref={ref} className="host" aria-label="Example" style={{ padding: 12, "--oc-fg": "navy" }}>
      <span>Inside</span>
    </ThemeScope>,
  );
  const root = ref.current;
  expect(root?.hasAttribute("data-omnichat-root")).toBe(true);
  expect(root?.dataset.theme).toBe("light");
  expect(root?.className).toBe("host");
  expect(root?.getAttribute("aria-label")).toBe("Example");
  expect(root?.style.padding).toBe("12px");
  expect(root?.style.getPropertyValue("--oc-fg")).toBe("navy");
  expect(root?.textContent).toBe("Inside");
  unmount();
  expect(ref.current).toBeNull();
});

test("changing and clearing the seed leaves nested roots, siblings and the host untouched", () => {
  const host = document.documentElement.outerHTML;
  const ref = createRef<HTMLDivElement>();
  const view = (props: ThemeScopeProps) => (
    <>
      <ThemeScope ref={ref} {...props}>
        <ThemeScope theme="high-contrast" seed={{ accentHue: 0, accentChroma: 0 }} />
      </ThemeScope>
      <ThemeScope />
    </>
  );
  const { container, rerender } = render(view({ theme: "dark", seed: { accentHue: 285, accentChroma: 0.18 } }));
  const root = ref.current;
  expect(root?.style.getPropertyValue("--oc-seed-h")).toBe("285");
  expect(root?.style.getPropertyValue("--oc-seed-c")).toBe("0.18");
  expect(root?.getAttribute("seed")).toBeNull();
  expect(root?.getAttribute("theme")).toBeNull();
  const nested = root?.firstElementChild;
  expect(nested?.getAttribute("data-theme")).toBe("high-contrast");
  rerender(view({ theme: "light", seed: { accentHue: 20, accentChroma: 0.1 } }));
  expect(ref.current).toBe(root);
  expect(root?.dataset.theme).toBe("light");
  expect(root?.style.getPropertyValue("--oc-seed-h")).toBe("20");
  rerender(view({}));
  expect(root?.style.getPropertyValue("--oc-seed-h")).toBe("");
  expect(root?.style.getPropertyValue("--oc-seed-c")).toBe("");
  expect(nested?.getAttribute("style")).toContain("--oc-seed-h: 0");
  expect(container.lastElementChild?.getAttribute("style")).toBeNull();
  container.remove();
  expect(document.documentElement.outerHTML).toBe(host);
});

test("server rendering emits the theme and seed without depending on hydration", () => {
  const html = renderToStaticMarkup(<ThemeScope theme="dark" seed={{ accentHue: 70, accentChroma: 0.08 }} />);
  expect(html).toContain('data-theme="dark"');
  expect(html).toContain("--oc-seed-h:70");
  expect(html).toContain("--oc-seed-c:0.08");
  expect(() => renderToStaticMarkup(<ThemeScope theme={"unknown" as "light"} />)).toThrow(/theme/i);
  expect(() => renderToStaticMarkup(<ThemeScope seed={{ accentHue: NaN, accentChroma: 0 }} />)).toThrow(RangeError);
});
