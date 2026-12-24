import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("a registered catalog card links live preference errors and clears them after keyboard edits", async ({ page }) => {
  await page.goto("/v1-a2ui-lab/controls");
  const summary = page.getByRole("group", { name: "Seat summary" });
  await expect(summary).toHaveAttribute("aria-live", "polite");
  await expect(summary).toContainText("2 seats · Window");
  const chip = page.getByRole("button", { name: "Window" });
  await chip.press("Space");
  await expect(summary).toHaveAttribute("aria-invalid", "true");
  await expect(summary).toHaveAccessibleDescription("Choose a seat preference");
  await expect(chip).toBeFocused();
  await expect(page.getByRole("button", { name: "Reserve seats" })).toBeDisabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await chip.press("Space");
  await expect(summary).not.toHaveAttribute("aria-describedby");
  await expect(summary.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reserve seats" })).toBeEnabled();
});

test("catalog editors and incoming passenger data share one surface model", async ({ page }) => {
  await page.goto("/v1-a2ui-lab/controls");
  const model = page.locator("pre");
  const passenger = page.getByLabel("Passenger", { exact: true });
  const reserve = page.getByRole("button", { name: "Reserve seats" });
  await passenger.fill("");
  await expect(passenger).toHaveAccessibleDescription("Enter a passenger name");
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(1);
  await expect(reserve).toBeDisabled();
  await passenger.fill("Jules");
  await expect(reserve).toBeEnabled();
  await page.getByLabel("Departure").fill("2027-01-03T10:15");
  await page.getByRole("searchbox").fill("aIS");
  await page.getByRole("button", { name: "Aisle" }).press("Enter");
  await page.getByRole("slider").press("ArrowRight");
  await page.getByRole("checkbox").press("Space");
  expect(JSON.parse(await model.innerText())).toEqual({
    name: "Jules", departure: "2027-01-03T10:15", extras: ["Window", "Aisle"], seats: 3, quiet: true,
  });
  await page.getByRole("button", { name: "Load passenger" }).click();
  await expect(passenger).toHaveValue("Lin Chen");
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuenow", "1");
  await expect(page.getByRole("checkbox")).toBeChecked();
  await page.getByRole("searchbox").clear();
  await expect(page.getByRole("button", { name: "Window" })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("reservations show progress, recover from rejection and accept a retry", async ({ page }) => {
  await page.goto("/v1-a2ui-lab/controls");
  const reserve = page.getByRole("button", { name: "Reserve seats" });
  const foreground = await reserve.evaluate(el => getComputedStyle(el).color);
  await expect(reserve.locator("span")).toHaveCSS("color", foreground);
  await reserve.click();
  await expect(reserve).toBeDisabled();
  await expect(reserve).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("status", { name: "Working" })).toBeVisible();
  await page.getByRole("button", { name: "Reject" }).click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Action failed");
  await reserve.click();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Reservation confirmed")).toBeVisible();
  await expect(reserve).toBeEnabled();
  await expect(reserve).toHaveAttribute("aria-busy", "false");
  await expect(alert).toHaveCount(0);
});
