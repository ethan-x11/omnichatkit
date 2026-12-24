import { expect, test, vi } from "vitest";
import { createA2AAdapter } from "../../../src/adapters/a2a";
import type { NormalizedStreamEvent, TransportAdapter, TransportSendRequest } from "../../../src/core";

const url = "/a2a";
const extension = "https://a2ui.org/a2a-extension/a2ui/v1.0";
const catalog = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const capabilities = { "1.0": { supportedCatalogIds: [catalog] } };
const model = { version: "1.0", surfaces: { trip: { city: "Kyoto" } } };
const request = {
  threadId: "thread", runId: "run",
  messages: [{ id: "old", role: "assistant", content: "Previous" }, { id: "prompt", role: "user", content: "Travel" }],
} as const;
const surface = { version: "1.0", createSurface: { surfaceId: "trip", catalogId: catalog } };
const update = { version: "1.0", updateDataModel: { surfaceId: "trip", value: { city: "Kyoto" } } };
const action = {
  version: "1.0", action: { name: "open", surfaceId: "trip", sourceComponentId: "root",
    timestamp: "2026-12-23T12:00:00Z", context: {} },
} as const;
const part = (...data: unknown[]) => ({ metadata: { mimeType: "application/a2ui+json" }, data });
const rpc = (result: unknown, id = "run") => ({ jsonrpc: "2.0", id, result });
const reply = (...parts: unknown[]) => ({ message: { messageId: "reply", role: "ROLE_AGENT", parts } });
const state = (state: string) => ({ statusUpdate: { status: { state } } });
const sse = (...frames: unknown[]) => new Response(frames.map(value => "data: " + JSON.stringify(value) + "\n\n").join(""),
  { headers: { "Content-Type": "text/event-stream" } });
function body(init?: RequestInit): unknown {
  if (typeof init?.body !== "string") throw new Error("Expected JSON body");
  return JSON.parse(init.body) as unknown;
}
async function collect(adapter: TransportAdapter, input: TransportSendRequest = request) {
  const events: NormalizedStreamEvent[] = [];
  for await (const event of adapter.send(input)) events.push(event);
  return events;
}

test("activates the v1.0 extension on the wire without an output mode and reads ordered task parts", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(sse(
    rpc({ task: { id: "t", status: { state: "TASK_STATE_WORKING" } } }),
    rpc({ artifactUpdate: { artifact: { artifactId: "route", parts: [
      { text: "Train 🚆" }, { data: [surface] }, part(surface, update), { text: " leaves soon." },
    ] } } }),
    rpc(state("TASK_STATE_COMPLETED")),
  ));
  const adapter = createA2AAdapter({ url, fetch, headers: { "X-Tenant": "test" } });
  expect(adapter.protocol).toBe("a2a");
  expect(await collect(adapter, { ...request, metadata: { a2uiRendererDataModel: model } })).toEqual([
    { type: "run-started" }, { type: "text-delta", partId: "route", delta: "Train 🚆" },
    { type: "a2ui", payload: surface }, { type: "a2ui", payload: update },
    { type: "text-delta", partId: "route", delta: " leaves soon." }, { type: "run-finished" },
  ]);
  const [target, init] = fetch.mock.calls[0] ?? [];
  const headers = new Headers(init?.headers);
  expect(target).toBe(url);
  expect(headers.get("X-A2A-Extensions")).toBe(extension);
  expect(headers.get("A2A-Version")).toBe("1.0");
  expect(headers.get("X-Tenant")).toBe("test");
  expect(headers.get("Accept")).toBe("text/event-stream");
  expect(body(init)).toEqual({
    jsonrpc: "2.0", id: "run", method: "SendStreamingMessage",
    params: { metadata: { "X-A2A-Extensions": extension }, message: {
      contextId: "thread", messageId: "prompt", role: "ROLE_USER", parts: [{ text: "Travel" }],
      metadata: { a2uiRendererCapabilities: capabilities },
    } },
  });
});

test("sends non-turn actions in a MIME-tagged array with opted-in data sync and validates replies", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(rpc(reply({ text: "OK" }, part(update)), "act")));
  const adapter = createA2AAdapter({ url, fetch, sendDataModel: true });
  const metadata = { threadId: "thread", messageId: "act", a2uiRendererDataModel: model };
  expect(await adapter.sendProtocolEnvelope(action, metadata, new AbortController().signal)).toEqual([update]);
  const init = fetch.mock.calls[0]?.[1];
  expect(new Headers(init?.headers).get("Accept")).toBe("application/json");
  expect(body(init)).toEqual({
    jsonrpc: "2.0", id: "act", method: "SendMessage",
    params: { metadata: { "X-A2A-Extensions": extension }, message: {
      contextId: "thread", messageId: "act", role: "ROLE_USER", parts: [part(action)],
      metadata: { a2uiRendererCapabilities: capabilities, a2uiRendererDataModel: model },
    } },
  });
});

test("a per-turn delivery preference overrides the A2A default without changing subsequent requests", async () => {
  const result = rpc(reply({ text: "OK" }));
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(result)).mockResolvedValueOnce(sse(result));
  const adapter = createA2AAdapter({ url, fetch });
  expect(await collect(adapter, { ...request, streaming: false })).toEqual(await collect(adapter));
  expect(body(fetch.mock.calls[0]?.[1])).toMatchObject({ method: "SendMessage" });
  expect(body(fetch.mock.calls[1]?.[1])).toMatchObject({ method: "SendStreamingMessage" });
});

test("unary turns support custom capabilities and omit inline catalogs by default", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json(rpc({
    task: { status: { state: "TASK_STATE_COMPLETED" }, artifacts: [{ parts: [part(surface)] }] },
  })));
  const rendererCapabilities = { "1.0": { supportedCatalogIds: ["urn:test"], inlineCatalogs: [] } };
  const adapter = createA2AAdapter({ url, fetch, streaming: false, rendererCapabilities, sendDataModel: true });
  expect(await collect(adapter, { ...request, metadata: { a2uiRendererDataModel: model } })).toEqual([
    { type: "run-started" }, { type: "a2ui", payload: surface }, { type: "run-finished" },
  ]);
  expect(body(fetch.mock.calls[0]?.[1])).toMatchObject({ method: "SendMessage", params: { message: {
    metadata: { a2uiRendererCapabilities: { "1.0": { supportedCatalogIds: ["urn:test"] } }, a2uiRendererDataModel: model },
  } } });
  expect(fetch.mock.calls[0]?.[1]?.body).not.toContain("inlineCatalogs");
  expect(rendererCapabilities["1.0"].inlineCatalogs).toEqual([]);
});

test("a direct agent reply closes the stream and unrelated MIME types never dispatch UI", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(sse(rpc(reply(
    { text: "OK" }, { metadata: { mimeType: "application/json" }, data: [surface] },
  ))));
  const events = await collect(createA2AAdapter({ url, fetch }));
  expect(events).toEqual([{ type: "run-started" }, { type: "text-delta", partId: "reply", delta: "OK" },
    { type: "run-finished" }]);
});

test("rejects invalid arrays, direction, RPC correlation, premature EOF and transport failures", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const adapter = createA2AAdapter({ url, fetch });
  for (const frame of [
    rpc(reply({ ...part(), data: surface })), rpc(reply(part(surface, action))),
    rpc(reply(part({ version: "1.0", createSurface: {} }))), rpc(reply(part(update)), "other"),
    rpc({ message: { parts: "wrong" } }), rpc({}), rpc(state("TASK_STATE_WORKING")), null,
    rpc(reply(null)), rpc({ task: { status: { state: "TASK_STATE_COMPLETED" }, artifacts: {} } }),
    rpc(state("TASK_STATE_FAILED")), { jsonrpc: "2.0", id: "run" },
  ]) {
    fetch.mockResolvedValueOnce(sse(frame));
    await expect(collect(adapter)).rejects.toThrow();
  }
  fetch.mockResolvedValueOnce(sse({ jsonrpc: "2.0", id: "run", error: { code: -1, message: "private" } }));
  await expect(collect(adapter)).rejects.toThrow("A2A RPC error (-1)");
  fetch.mockResolvedValueOnce(new Response("private", { status: 403 }));
  await expect(collect(adapter)).rejects.toThrow("A2A request failed (HTTP 403)");
  fetch.mockResolvedValueOnce(sse(rpc(reply(part(surface)))));
  await expect(collect(createA2AAdapter({ url, fetch, maxFrameBytes: 16 }))).rejects.toThrow(/maxFrameBytes/);
});

test("rejects invalid local metadata and aborted requests without any I/O", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const adapter = createA2AAdapter({ url, fetch, sendDataModel: true });
  const controller = new AbortController();
  expect(() => createA2AAdapter({ url: "  " })).toThrow();
  expect(() => createA2AAdapter({ url, rendererCapabilities: {} })).toThrow();
  await expect(adapter.sendProtocolEnvelope({ version: "1.0", action: {} }, {}, controller.signal)).rejects.toThrow();
  await expect(collect(adapter, { ...request, metadata: { a2uiRendererDataModel: {} } })).rejects.toThrow();
  await expect(collect(adapter, { ...request, messages: [] })).rejects.toThrow();
  controller.abort();
  await expect(collect(adapter, { ...request, signal: controller.signal })).rejects.toThrow(/abort/i);
  expect(fetch).not.toHaveBeenCalled();
});

test("input-required status delivers the prompt and only explicit opt-in forwards inline catalogs", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(sse(rpc({
    statusUpdate: { status: { state: "TASK_STATE_INPUT_REQUIRED", message: reply({ text: "Which date?" }).message } },
  }))).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const rendererCapabilities = { "1.0": { supportedCatalogIds: [catalog], inlineCatalogs: [] } };
  const adapter = createA2AAdapter({ url, fetch, rendererCapabilities, includeInlineCatalogs: true, sendDataModel: true });
  const metadata = { threadId: "thread", a2uiRendererDataModel: model, sendDataModel: false };
  expect(await collect(adapter, { ...request, metadata })).toEqual([
    { type: "run-started" }, { type: "text-delta", partId: "reply", delta: "Which date?" }, { type: "run-finished" },
  ]);
  expect(await adapter.sendProtocolEnvelope(action, metadata, new AbortController().signal)).toBeUndefined();
  for (const [, init] of fetch.mock.calls) {
    expect(init?.body).toContain("inlineCatalogs");
    expect(init?.body).not.toContain("a2uiRendererDataModel");
  }
});

test("abort suppresses buffered UI and completion for streamed and unary turns", async () => {
  for (const [streaming, count] of [[true, 1], [false, 1], [true, 3]] as const) {
    const frame = rpc(reply(part(surface, update)));
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(streaming ? sse(frame) : Response.json(frame));
    const adapter = createA2AAdapter({ url, streaming, fetch });
    const controller = new AbortController();
    const events = adapter.send({ ...request, signal: controller.signal })[Symbol.asyncIterator]();
    for (let i = 0; i < count; i++) await events.next();
    controller.abort();
    await expect(events.next()).rejects.toThrow(/abort/i);
    expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  }
});

test("unary responses never mark a working task as finished", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(() => Promise.resolve(Response.json(rpc({
    task: { status: { state: "TASK_STATE_WORKING" } },
  }))));
  const adapter = createA2AAdapter({ url, streaming: false, fetch });
  await expect(collect(adapter)).rejects.toThrow(/terminal/i);
  await expect(adapter.sendProtocolEnvelope(action, { threadId: "thread", messageId: "run" },
    new AbortController().signal)).rejects.toThrow(/terminal/i);
});
