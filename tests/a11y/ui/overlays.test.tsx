import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { axe } from "vitest-axe";
import { Dialog, Drawer, Popover, Sheet, ThemeScope, Tooltip } from "../../../src/ui";
import { mockTopLayer } from "../../components/ui/top-layer";

mockTopLayer();

test.each(["light", "dark", "high-contrast"] as const)("%s overlays have accessible names and correct modality", async theme => {
  for (const Panel of [Dialog, Sheet, Drawer, Popover]) {
    const { container, unmount } = render(
      <ThemeScope theme={theme}>
        <Panel trigger="Open" title="Journey" description="Your trip" defaultOpen>
          <button>Confirm</button>
        </Panel>
      </ThemeScope>,
    );
    const dialog = screen.getByRole("dialog", { name: "Journey", description: "Your trip" });
    expect(dialog.getAttribute("aria-modal")).toBe(Panel === Popover ? null : "true");
    const result = await axe(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map(item => item.id)).toEqual([]);
    unmount();
  }
  render(<ThemeScope theme={theme}><Tooltip trigger="Info" defaultOpen>Directions</Tooltip></ThemeScope>);
  expect(screen.getByRole("button", { description: "Directions" }).hasAttribute("aria-modal")).toBe(false);
});
