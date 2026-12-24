import { expect, replies, send, test } from "./harness";

/** Renderer envelopes in arrival order, whichever way the protocol wraps them. */
function envelopes(entries: { body?: Record<string, unknown> }[]) {
  const names: Record<string, string> = { a2ui_action: "action", a2ui_error: "error",
    a2ui_call_function: "callAgentFunction", a2ui_function_response: "rendererFunctionResponse" };
  return entries.flatMap(({ body = {} }): Record<string, unknown>[] => {
    if (body.envelope) return [body.envelope as Record<string, unknown>];
    const params = body.params as { name?: string; arguments?: unknown; message?: { parts: { data?: Record<string, unknown>[] }[] } } | undefined;
    const kind = params?.name && names[params.name];
    if (kind) return [{ version: "1.0", [kind]: params.arguments }];
    return params?.message?.parts.flatMap(part => part.data ?? []) ?? [];
  });
}

for (const protocol of ["ag-ui", "a2a", "mcp"]) {
  test(`${protocol} carries function calls in both directions`, async ({ page, backend }) => {
    await backend.open({ protocol });
    await send(page, "Trains");
    await backend.release();
    const reply = replies(page).last();
    // The card asks the agent for a fare as soon as it renders.
    await expect(reply.getByText("Fare ¥9,000")).toBeVisible();
    await expect(reply.getByText("Doors not assigned")).toBeVisible();
    await reply.getByRole("button", { name: "Hold seats" }).click();
    // The agent answers the click, calls doorSide in the app, then uses its result.
    await expect(reply.getByText("Held 2 seats")).toBeVisible();
    await expect(reply.getByText("Doors open on the left")).toBeVisible();

    const entries = await backend.log(protocol);
    const messages = envelopes(entries);
    expect(messages.find(message => "action" in message)?.action).toMatchObject({
      name: "hold", surfaceId: "board", sourceComponentId: "hold", context: { seats: 2 } });
    expect(messages.find(message => "rendererFunctionResponse" in message)?.rendererFunctionResponse)
      .toEqual({ functionCallId: "doors-1", value: "left" });
    expect(messages.filter(message => "error" in message)).toEqual([]);
    // The surface opted in to sharing its model. Only the action carries it.
    const shared = entries.filter(entry => JSON.stringify(entry.body).includes('"surfaces":{"board":{"seats":2}}'));
    expect(envelopes(shared).map(message => Object.keys(message)[1])).toEqual(["action"]);
    // Stateful agents need every envelope in the conversation that created the card.
    if (protocol !== "mcp") {
      const threads = entries.map(({ body }) => protocol === "a2a" ? (body?.params as { message: { contextId: string } }).message.contextId
        : body?.threadId ?? (body?.metadata as { threadId: string }).threadId);
      expect(threads.length).toBeGreaterThan(3);
      expect(new Set(threads).size).toBe(1);
    }
    expect(await page.evaluate(() => (window as { chatErrors?: string[] }).chatErrors)).toBeUndefined();
  });

  test(`${protocol} reports a refused agent function without breaking the card`, async ({ page, backend }) => {
    test.skip(protocol === "mcp", "The MCP template always offers seats");
    await backend.open({ protocol });
    await send(page, "Sold out");
    await backend.release();
    const reply = replies(page).last();
    await expect(reply.getByText("Platform 4")).toBeVisible();
    await expect.poll(async () => envelopes(await backend.log(protocol)).filter(message => "error" in message))
      .toEqual([{ version: "1.0", error: { functionCallId: expect.any(String) as unknown, code: "EXPRESSION_ERROR", message: "No seats left" } }]);
    await expect(reply.getByText("Fare ¥")).toHaveCount(0);
    await expect(reply).toContainText("Found one.");
  });
}

test("classic has no envelope channel, so the card stays readable and its action can be retried", async ({ page, backend }) => {
  await backend.open({ protocol: "classic" });
  await send(page, "Trains");
  await backend.release();
  const reply = replies(page).last();
  await expect(reply.getByText("Platform 4")).toBeVisible();
  await reply.getByRole("button", { name: "Hold seats" }).click();
  await expect(reply.getByText("Action failed. Try again.")).toBeVisible();
  await expect(reply.getByRole("button", { name: "Hold seats" })).toBeEnabled();
  await expect(reply).toContainText("Found one.");
});
