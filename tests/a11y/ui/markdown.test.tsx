import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { axe } from "vitest-axe";
import { MarkdownView, ThemeScope } from "../../../src/ui";

afterEach(cleanup);

test.each(["light", "dark", "high-contrast"] as const)("%s Markdown exposes headings, labelled tasks and safe links", async theme => {
  const { container } = render(
    <ThemeScope theme={theme}>
      <MarkdownView>{"## Checklist\n\n- [x] Book **tickets**\n- [ ] Pack\n\n[Guide](https://example.org)"}</MarkdownView>
    </ThemeScope>,
  );
  await screen.findByRole("heading", { name: "Checklist" }, { timeout: 4000 });
  expect(screen.getByRole("checkbox", { name: "Book tickets" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Guide" })).toBeTruthy();
  const results = await axe(container, { rules: { "color-contrast": { enabled: false } } });
  expect(results.violations.map(item => item.id)).toEqual([]);
});
