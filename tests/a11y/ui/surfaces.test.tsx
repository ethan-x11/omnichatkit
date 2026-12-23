import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { axe } from "vitest-axe";
import {
  Alert, Avatar, AvatarFallback, Badge, Card, Separator, Skeleton, ThemeScope, Toast,
} from "../../../src/ui";

afterEach(cleanup);

test.each(["light", "dark", "high-contrast"] as const)("%s surfaces announce changes and allow keyboard dismissal", async theme => {
  const user = userEvent.setup();
  const { container } = render(
    <ThemeScope theme={theme}>
      <Card>
        <Avatar aria-label="Aiko Tanaka" role="img"><AvatarFallback>AT</AvatarFallback></Avatar>
        <Badge variant="success">On time</Badge>
        <Separator />
        <Card><Skeleton /><Alert variant="warning">Platform change</Alert></Card>
      </Card>
      <Toast duration={0}>Trip updated</Toast>
    </ThemeScope>,
  );
  expect(screen.getByRole("img", { name: "Aiko Tanaka" })).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("Platform change");
  expect(screen.getByRole("status").textContent).toContain("Trip updated");
  const results = await axe(container, { rules: { "color-contrast": { enabled: false } } });
  expect(results.violations).toEqual([]);
  await user.tab();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Dismiss notification" }));
  await user.keyboard("{Enter}");
  expect(screen.queryByRole("status")).toBeNull();
});
