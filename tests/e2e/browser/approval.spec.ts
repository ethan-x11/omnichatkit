import { expect, replies, send, test } from "./harness";

for (const protocol of ["ag-ui", "classic"]) {
  test(`${protocol} runs a client tool with the arguments the user edited`, async ({ page, backend }) => {
    await backend.open({ protocol });
    await send(page, "Reserve");
    const review = page.getByRole("group", { name: "Approve “Reserve seats”?" });
    await review.getByRole("button", { name: "Edit arguments" }).click();
    const editor = review.getByRole("textbox", { name: "Tool arguments" });
    // The schema allows four seats. An invalid edit must neither run nor reach the agent.
    await editor.fill('{"seats": 9}');
    await review.getByRole("button", { name: "Approve edits" }).click();
    await expect(review.getByRole("alert")).toContainText("Invalid arguments");
    expect(await backend.log(protocol)).toHaveLength(1);
    await editor.fill('{"seats": 3}');
    await review.getByRole("button", { name: "Approve edits" }).click();
    await expect(replies(page).last()).toContainText("Reserved 3 seats under RAIL-7.");
    await expect(review).toHaveCount(0);
    expect(await page.evaluate(() => (window as { reservations?: number[] }).reservations)).toEqual([3]);
    expect(await backend.log(protocol)).toHaveLength(2);
    await send(page, "Kyoto");
    await expect(replies(page).last()).toContainText("You said Kyoto.");
  });

  test(`${protocol} tells the agent when the user rejects a tool`, async ({ page, backend }) => {
    await backend.open({ protocol });
    await send(page, "Reserve");
    await page.getByRole("button", { name: "Reject" }).click();
    await expect(replies(page).last()).toContainText("No seats were reserved.");
    expect(await page.evaluate(() => (window as { reservations?: number[] }).reservations)).toBeUndefined();
  });
}
