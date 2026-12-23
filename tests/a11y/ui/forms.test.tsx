import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { axe } from "vitest-axe";
import { Button, Checkbox, Input, Select, Slider, Switch, Textarea, ThemeScope } from "../../../src/ui";

afterEach(cleanup);

test.each(["light", "dark", "high-contrast"] as const)("%s form controls have names and keyboard access", async theme => {
  const user = userEvent.setup();
  const { container } = render(
    <ThemeScope theme={theme}>
      <form aria-label="Preferences">
        <label>Name <Input /></label>
        <label>Notes <Textarea /></label>
        <label>Meal <Checkbox /></label>
        <label>Notify <Switch /></label>
        <label>Minutes <Slider min={5} max={60} step={5} defaultValue={15} /></label>
        <label>Seat <Select><option>Window</option></Select></label>
        <Button disabled>Unavailable</Button>
        <Button>Save</Button>
      </form>
    </ThemeScope>,
  );
  // jsdom has no layout. Check rendered foreground colors in Chromium.
  const result = await axe(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations).toEqual([]);
  for (const name of ["Name", "Notes", "Meal", "Notify", "Minutes", "Seat"]) {
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText(name));
  }
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
});
