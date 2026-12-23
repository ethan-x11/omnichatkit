import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { axe } from "vitest-axe";
import { Collapsible, Command, DropdownMenu, ScrollArea, Tabs, ThemeScope } from "../../../src/ui";
import { mockTopLayer } from "../../components/ui/top-layer";

mockTopLayer();

test.each(["light", "dark", "high-contrast"] as const)("%s navigation and actions are keyboard accessible", async theme => {
  const user = userEvent.setup();
  const items = [{ label: "Kyoto", value: "kyoto" }, { label: "Tokyo", value: "tokyo" }];
  const { container } = render(
    <ThemeScope theme={theme}>
      <Tabs label="Travel" items={[
        { title: "Stations", value: "stations", content: <ScrollArea aria-label="Stations">Kyoto</ScrollArea> },
        { title: "Info", value: "info", content: "Train" },
      ]} />
      <Collapsible trigger="Details">09:00</Collapsible>
      <Command label="Find station" items={items} onSelect={vi.fn()} />
      <DropdownMenu trigger="Destination" items={items} onSelect={vi.fn()} />
    </ThemeScope>,
  );
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("tab", { selected: true }));
  await user.click(screen.getByText("Details"));
  await user.click(screen.getByText("Destination"));
  expect(screen.getByRole("menu", { name: "Destination" })).toBeTruthy();
  const result = await axe(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(item => item.id)).toEqual([]);
});
