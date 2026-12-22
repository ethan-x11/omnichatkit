import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { Smoke } from "../visual/Package.stories";

afterEach(cleanup);

test("the package story switches imports with the keyboard", async () => {
  const user = userEvent.setup();
  render(<Smoke.render />);
  const path = screen.getByRole("status");
  expect(path.textContent).toBe("omnichatkit/core");
  await user.tab();
  await user.keyboard("{ArrowRight}");
  expect(path.textContent).toBe("omnichatkit/a2ui");
  await user.keyboard("{ArrowRight}");
  expect(path.textContent).toBe("omnichatkit/ui");
  await user.keyboard("{ArrowRight}");
  expect(path.textContent).toBe("omnichatkit/a2ui/catalog-basic");
  await user.keyboard("{ArrowRight}");
  expect(path.textContent).toBe("omnichatkit/core");
});
