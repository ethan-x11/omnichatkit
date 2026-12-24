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

test("reasoning follows advertised options and resets when switching to a plain model", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(Response.json({ data: [
    { id: "binary", reasoning: { allowed_options: ["on", "off", "on", "unknown"], default: "on" } },
    { id: "plain", reasoning: { allowed_options: "on", default: "on" } },
  ] }))));
  const { store } = setup({ modelSelector: { extraProperties: [{
    key: "reasoningEffort", label: "Thinking", showInTrigger: true,
    options: [{ label: "On", value: "on" }, { label: "Off", value: "off" }, { label: "High", value: "high" }],
  }] } });
  click("Select model");
  fireEvent.click(await screen.findByRole("option", { name: /binary/ }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  fireEvent.click(screen.getByRole("button", { name: /binary\s*On/ }));
  expect(screen.queryByRole("option", { name: "High" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Thinking"), { target: { value: "1" } });
  expect(store.getState().models.parameters.reasoningEffort).toBe("off");
  fireEvent.click(await screen.findByRole("option", { name: /plain/ }));
  await waitFor(() => { expect(screen.queryByRole("dialog")).toBeNull(); });
  click("plain");
  await screen.findByRole("option", { name: /binary/ });
  expect(screen.queryByLabelText("Thinking")).toBeNull();
  expect(store.getState().models.parameters.reasoningEffort).toBeUndefined();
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
