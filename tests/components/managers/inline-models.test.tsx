import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { ChatManager, OmniChatProvider, type ChatManagerProps } from "../../../src";
import { createOmniChatStore, type TransportAdapter, type TransportSendRequest } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
afterEach(() => { vi.unstubAllGlobals(); });

function setup(props: ChatManagerProps) {
  const store = createOmniChatStore({ instanceId: "inline" });
  const requests: TransportSendRequest[] = [];
  const transport: TransportAdapter = { protocol: "custom", async *send(request) {
    requests.push(request);
    yield await Promise.resolve({ type: "run-finished" as const });
  } };
  const view = render(<OmniChatProvider store={store} config={{ transport }}>
    <ChatManager {...props} />
  </OmniChatProvider>);
  return { store, requests, view };
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("disabled by default, with no request", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  setup({});
  expect(screen.queryByRole("button", { name: "Select model" })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test("choosing an endpoint model before the first send preserves the draft and forwards its ID", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ data: [
    { id: "north/alpha" }, { id: "north/alpha" }, { id: " " }, null,
    { id: "text-embedding-small" }, { id: "vectors", type: "embedding" },
  ] }));
  vi.stubGlobal("fetch", fetch);
  const { store, requests } = setup({ modelSelector: true });
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "hello" } });
  expect(fetch).not.toHaveBeenCalled();
  click("Select model");
  const result = await screen.findByRole("option", { name: /north\/alpha/ });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  expect(fetch.mock.calls[0]?.[0]).toBe("/api/models");
  fireEvent.click(result);
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  expect(store.getState().sessionOrder).toHaveLength(0);
  expect(screen.getByDisplayValue("hello")).toBeDefined();
  click("Send");
  await waitFor(() => { expect(requests[0]?.forwardedProps?.modelId).toBe("north/alpha"); });
  expect(store.getState().models.activeModelId).toBe("north/alpha");
  expect(store.getState().models.effective).toEqual({ toolCalling: false, a2uiCatalogIds: [] });
  expect(store.getState().modelSwitches).toHaveLength(0);
});

test("failed discovery retries the configured URL and distinguishes an empty list", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(new Response("private", { status: 401 }))
    .mockResolvedValueOnce(Response.json({ data: [] }));
  vi.stubGlobal("fetch", fetch);
  setup({ modelSelector: { modelsEndpoint: "/local/models" } });
  click("Select model");
  expect((await screen.findByRole("alert")).textContent).not.toContain("private");
  click("Retry");
  await screen.findByText("No chat models available");
  expect(fetch.mock.calls.map(call => call[0])).toEqual(["/local/models", "/local/models"]);
});

test("closing the menu cancels discovery", async () => {
  const fetch = vi.fn(() => new Promise<Response>(() => { /* pending request */ }));
  vi.stubGlobal("fetch", fetch);
  setup({ modelSelector: true });
  click("Select model");
  await screen.findByText("Loading models…");
  const options = vi.mocked(globalThis.fetch).mock.calls[0]?.[1];
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(options?.signal?.aborted).toBe(true);
});
