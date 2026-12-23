import { expect, test, vi } from "vitest";
import { createMCPAdapter } from "../../../src/adapters/mcp";
import type { A2UIRendererToAgentMessage, NormalizedStreamEvent, TransportAdapter } from "../../../src/core";

const url = "/mcp";
const ui = "org.a2ui/ui";
const mimeType = "application/a2ui+json";
const uri = "a2ui://trip";
const catalogId = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const caps = { "1.0": { supportedCatalogIds: [catalogId] } };
const surface = { version: "1.0", createSurface: { surfaceId: "trip", catalogId, sendDataModel: true } };
const update = { version: "1.0", updateDataModel: { surfaceId: "trip", path: "/city", value: "Kyoto" } };
const fn = { functionCallId: "fn", callFunction: { "@call": "lookup", catalogId, args: {} } };
const call = { version: "1.0", callRendererFunction: fn };
const answer = { version: "1.0", agentFunctionResponse: { functionCallId: "fn", value: "OK" } };
const request = {
  runId: "run", threadId: "rail", messages: [{ id: "m", role: "user", content: "Find a train" }],
} as const;
const action = { version: "1.0", action: {
  surfaceId: "trip", name: "book", sourceComponentId: "root", timestamp: "2026-12-23T12:00:00Z", context: {},
} } as const;
const appTools = ["a2ui_action", "a2ui_call_function", "a2ui_function_response", "a2ui_error"]
  .map(name => ({ name, _meta: { [ui]: { visibility: ["app"] } } }));
const tool = { name: "train", _meta: { [ui]: { resourceUri: uri }, ui: { resourceUri: "a2ui://old" } } };
const tools = { tools: [tool, ...appTools] };
const resource = (messages: unknown[], address = uri) => ({
  uri: address, mimeType, text: JSON.stringify(messages),
});
const template = { contents: [resource([surface])] };
const a2ui = (payload: unknown) => ({ type: "a2ui", payload });
const started = { type: "run-started" };
const finished = { type: "run-finished" };

interface Rpc {
  id: string;
  method: string;
  params: { name?: string; uri?: string; arguments?: unknown; _meta: Record<string, unknown> };
}

function fixture(...results: unknown[]) {
  const requests: Rpc[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>((target, init) => {
    if (target !== url || typeof init?.body !== "string") throw new Error("Unexpected endpoint");
    const rpc = JSON.parse(init.body) as Rpc;
    requests.push(rpc);
    const result = results.shift();
    if (!result) throw new Error("Unexpected request");
    return Promise.resolve(result instanceof Response ? result : Response.json({ jsonrpc: "2.0", id: rpc.id, result }));
  });
  const adapter = createMCPAdapter({ url, fetch, toolName: "train" });
  return { adapter, requests, fetch };
}

async function collect(adapter: TransportAdapter, threadId = "rail") {
  const events: NormalizedStreamEvent[] = [];
  for await (const event of adapter.send({ ...request, threadId })) events.push(event);
  return events;
}

test("discovers capabilities and hydrates the namespaced layout before ordered per-call updates", async () => {
  const agentCapabilities = { "1.0": { ...caps["1.0"], acceptsInlineCatalogs: true } };
  const { adapter, requests, fetch } = fixture(
    { capabilities: { extensions: { [ui]: { agentCapabilities } } } }, tools,
    { _meta: { [ui]: { messages: [update] } }, content: [
      { type: "text", text: "Trip found" },
      { type: "resource", resource: resource([call]) },
    ], structuredContent: { ignored: true } },
    { contents: [resource([surface, answer])] },
  );
  expect(adapter.protocol).toBe("mcp");
  const rendererCapabilities = { "1.0": { ...caps["1.0"], inlineCatalogs: [] } };
  expect(await adapter.negotiateCapabilities(rendererCapabilities)).toEqual(agentCapabilities);
  expect(await collect(adapter)).toEqual([started, { type: "text-delta", partId: "run", delta: "Trip found" },
    a2ui(surface), a2ui(update), a2ui(call), finished]);
  expect(requests.map(r => r.method)).toEqual(["server/discover", "tools/list", "tools/call", "resources/read"]);
  expect(requests[2]?.params).toMatchObject({ name: "train", arguments: { prompt: "Find a train" } });
  expect(requests[3]?.params.uri).toBe(uri);
  expect(new Set(requests.map(r => r.id)).size).toBe(4);
  requests.forEach((request, index) => {
    const headers = new Headers(fetch.mock.calls[index]?.[1]?.headers);
    expect(headers.get("Mcp-Method")).toBe(request.method);
    expect(request.params._meta["io.modelcontextprotocol/protocolVersion"]).toBe("2026-07-28");
    expect(request.params._meta["io.modelcontextprotocol/clientCapabilities"]).toEqual({
      extensions: { [ui]: { rendererCapabilities: index ? rendererCapabilities : caps } },
    });
  });
});

test("legacy layout fallback, descriptor override, suppression and explicit structured content targets", async () => {
  const legacy = { ui: { resourceUri: "a2ui://legacy" } };
  const result = { content: [], structuredContent: { city: "Osaka" } };
  const expected = a2ui({ version: "1.0", updateDataModel: { surfaceId: "trip", path: "/", value: result.structuredContent } });
  const a = fixture(tools, { ...result, _meta: legacy }, { contents: [resource([surface], "a2ui://legacy")] });
  expect(await collect(a.adapter)).toEqual([started, a2ui(surface), expected, finished]);
  expect(a.requests[2]?.params.uri).toBe("a2ui://legacy");
  const b = fixture({ tools: [{ name: "train", _meta: legacy }] }, {
    ...result, _meta: { ...legacy, [ui]: { resourceUri: [], structuredContentSurfaceId: "trip" } },
  });
  expect(await collect(b.adapter)).toEqual([started, expected, finished]);
  expect(b.requests).toHaveLength(2);
  for (const hint of [
    { resourceUri: "https://external.invalid/" }, { resourceUri: uri, mimeType: "text/html" }, { resourceUri: [] },
  ]) {
    const c = fixture(tools, { ...result, _meta: { ...legacy, [ui]: hint } });
    expect(await collect(c.adapter)).toEqual([started, finished]);
    expect(c.requests).toHaveLength(2);
  }
});

test("routes action, function, reply and error arguments to app tools and isolates synchronized surfaces", async () => {
  const model = { version: "1.0", surfaces: { trip: { city: "Kyoto" }, other: { private: true } } };
  const envelopes: A2UIRendererToAgentMessage[] = [
    action,
    { version: "1.0", callAgentFunction: { ...fn, surfaceId: "trip" } },
    { version: "1.0", rendererFunctionResponse: { functionCallId: "fn", value: null } },
    { version: "1.0", error: { surfaceId: "trip", code: "OTHER", message: "Invalid" } },
  ];
  const { adapter, requests } = fixture(tools, { content: [] }, template,
    ...[call, answer, update, update].flatMap(message => [tools, { content: [], _meta: { [ui]: { messages: [message] } } }]));
  await collect(adapter);
  const signal = new AbortController().signal;
  const metadata = { threadId: "rail", a2uiRendererDataModel: model };
  await expect(adapter.sendProtocolEnvelope(action, { ...metadata, threadId: "other" }, signal)).rejects.toThrow();
  for (const [i, envelope] of envelopes.entries()) {
    const response = await adapter.sendProtocolEnvelope(envelope, metadata, signal);
    expect(response).toEqual([[call], [answer], [update], [update]][i]);
  }
  const calls = requests.filter(r => r.method === "tools/call").slice(1);
  expect(calls.map(r => r.params.name)).toEqual(appTools.map(t => t.name));
  expect(calls.map(r => r.params.arguments)).toEqual(envelopes.map(({ version, ...fields }) => {
    expect(version).toBe("1.0");
    return Object.values(fields)[0];
  }));
  for (const { params } of calls) {
    expect(params._meta["org.a2ui/rendererDataModel"]).toEqual({ version: "1.0", surfaces: { trip: model.surfaces.trip } });
  }
  await expect(adapter.sendProtocolEnvelope({ version: "1.0", action: {} }, metadata, signal)).rejects.toThrow();
});

test("failed calls, bad templates and invalid envelopes cannot hydrate partial UI", async () => {
  for (const result of [
    { isError: true, content: [] }, { resultType: "input_required" },
    { content: [], _meta: { [ui]: { messages: [action] } } },
    { content: [{ type: "resource", resource: { mimeType, text: "broken" } }] },
  ]) {
    const { adapter, requests } = fixture(tools, result);
    await expect(collect(adapter)).rejects.toThrow();
    expect(requests).toHaveLength(2);
  }
  for (const contents of [[], [resource([surface], "a2ui://other")], [{ ...resource([surface]), mimeType: "text/plain" }]]) {
    await expect(collect(fixture(tools, { content: [] }, { contents }).adapter)).rejects.toThrow();
  }
});

test("reserved tools cannot be invoked as turns, and abort and HTTP errors are sanitized", async () => {
  const { fetch, adapter } = fixture(new Response("sensitive", { status: 403 }));
  await expect(collect(adapter)).rejects.toThrow("MCP request failed (HTTP 403)");
  expect(() => createMCPAdapter({ url, toolName: "a2ui_action" })).toThrow();
  const signal = AbortSignal.abort();
  await expect(adapter.send({ ...request, signal })[Symbol.asyncIterator]().next()).rejects.toThrow(/abort/i);
  expect(fetch).toHaveBeenCalledOnce();
});

const noLayout = { tools: [{ name: "train" }, ...appTools] };

test("negotiation handles missing and invalid capabilities and rejects untrusted RPC replies", async () => {
  const { adapter, requests } = fixture({ capabilities: {} }, {}, { capabilities: { extensions: {
    [ui]: { agentCapabilities: { "1.0": { acceptsInlineCatalogs: 1 } } },
  } } });
  expect(await adapter.negotiateCapabilities(caps)).toBeNull();
  expect(await adapter.negotiateCapabilities(caps)).toBeNull();
  await expect(adapter.negotiateCapabilities(caps)).rejects.toThrow(/agent capabilities/);
  await expect(adapter.negotiateCapabilities({})).rejects.toThrow(/renderer capabilities/);
  expect(requests).toHaveLength(3);
  for (const response of [
    Response.json({ jsonrpc: "2.0", id: "other", result: {} }),
    Response.json({ jsonrpc: "2.0", id: "rpc-1", error: { code: -32602, message: "secret" } }),
    new Response("unrelated", { headers: { "Content-Type": "text/html" } }),
    new Response("data: {}\n\n", { headers: { "Content-Type": "text/event-stream" } }),
    new Response("", { headers: { "Content-Type": "text/event-stream" } }),
  ]) {
    await expect(fixture(response).adapter.negotiateCapabilities(caps)).rejects.toThrow(/MCP/);
  }
});

test("streamable HTTP handles progress notifications and paged tools with mapped arguments", async () => {
  const notification = { jsonrpc: "2.0", method: "notifications/progress" };
  const frame = { jsonrpc: "2.0", id: "rpc-1", result: { tools: [], nextCursor: "more" } };
  const response = new Response("data:\n\n" + [notification, frame].map(value => "data: " + JSON.stringify(value) + "\n\n").join(""),
    { headers: { "Content-Type": "text/event-stream" } });
  const { requests, fetch } = fixture(response, noLayout, { content: [{ type: "text", text: "Express" }] });
  const adapter = createMCPAdapter({ url, fetch, toolName: "train", argumentsFor: input => ({ route: input.threadId }) });
  expect(await collect(adapter)).toEqual([started, { type: "text-delta", partId: "run", delta: "Express" }, finished]);
  expect(requests[1]?.params).toMatchObject({ cursor: "more" });
  expect(requests[2]?.params.arguments).toEqual({ route: "rail" });
});

test("tool discovery stops on invalid descriptors, denied visibility, missing tools and cursor cycles", async () => {
  const cycle = { tools: [], nextCursor: "same" };
  const restricted = { tools: [{ ...tool, _meta: { [ui]: { visibility: ["app"] } } }] };
  for (const pages of [[{}], [{ tools: [] }], [restricted], [cycle, cycle]]) {
    const { adapter, requests } = fixture(...pages);
    await expect(collect(adapter)).rejects.toThrow();
    expect(requests.every(r => r.method === "tools/list")).toBe(true);
  }
  expect(() => createMCPAdapter({ url: "", toolName: "train" })).toThrow();
  for (const content of [null, [null]]) {
    await expect(collect(fixture(noLayout, { content }).adapter)).rejects.toThrow();
  }
});

test("repeated templates initialize once, then update and delete invalidates ownership", async () => {
  const deleted = { version: "1.0", deleteSurface: { surfaceId: "trip" } };
  const components = { version: "1.0", updateComponents: {
    surfaceId: "trip", components: [{ id: "root", component: "Text", text: "Trip" }],
  } };
  const initial = { contents: [resource([surface, components, update])] };
  const { adapter, requests } = fixture(tools, { content: [] }, initial, tools, {
    content: [], _meta: { [ui]: { messages: [update] } },
  }, initial, tools, { content: [], _meta: { [ui]: { messages: [deleted] } } });
  expect(await collect(adapter)).toEqual([started, a2ui(surface), a2ui(components), a2ui(update), finished]);
  expect(await collect(adapter)).toEqual([started, a2ui(update), finished]);
  const send = () => adapter.sendProtocolEnvelope(action, { threadId: "rail" }, new AbortController().signal);
  expect(await send()).toEqual([deleted]);
  await expect(send()).rejects.toThrow(/owner/);
  expect(requests.filter(r => r.method === "tools/call")).toHaveLength(3);
});

test("explicit inline data takes priority and unrelated data is never forwarded", async () => {
  const create = { version: "1.0", createSurface: { ...surface.createSurface, dataModel: { city: "Tokyo" } } };
  const { adapter, requests } = fixture(noLayout, {
    content: [], _meta: { [ui]: { messages: [create], structuredContentSurfaceId: "trip" } },
    structuredContent: { city: "Kyoto" },
  }, { tools: [{ name: "a2ui_action", _meta: { [ui]: { visibility: ["model"] } } }] });
  const model = { version: "1.0", surfaces: { unrelated: { city: "Osaka" } } };
  const events = [];
  for await (const e of adapter.send({ ...request, metadata: { a2uiRendererDataModel: model } })) events.push(e);
  expect(events).toEqual([started, a2ui(create), finished]);
  expect(requests[1]?.params._meta).not.toHaveProperty("org.a2ui/rendererDataModel");
  const signal = new AbortController().signal;
  await expect(adapter.sendProtocolEnvelope(action, { threadId: "rail", a2uiRendererDataModel: {} }, signal))
    .rejects.toThrow(/data model/);
  await expect(adapter.sendProtocolEnvelope(action, { threadId: "rail" }, signal)).rejects.toThrow(/visibility/);
  await expect(adapter.sendProtocolEnvelope({
    version: "1.0", rendererFunctionResponse: { functionCallId: "other", value: 1 },
  }, { threadId: "rail" }, signal)).rejects.toThrow(/function/);
  adapter.clearSession("rail");
  await expect(adapter.sendProtocolEnvelope(action, { threadId: "rail" }, signal)).rejects.toThrow(/owner/);
});

test("stopping before buffered content is delivered discards it without registering new surfaces", async () => {
  for (const content of [[], [{ type: "text", text: "Trip" }]]) {
    const { adapter } = fixture(tools, { content }, template);
    const controller = new AbortController();
    const events = adapter.send({ ...request, signal: controller.signal })[Symbol.asyncIterator]();
    await events.next();
    controller.abort();
    await expect(events.next()).rejects.toThrow(/abort/i);
    await expect(adapter.sendProtocolEnvelope(action, { threadId: "rail" }, new AbortController().signal))
      .rejects.toThrow(/owner/);
  }
});

test("closing an in-flight session stops the tool call after discovery", async () => {
  const { adapter, requests } = fixture(tools);
  const events = adapter.send(request)[Symbol.asyncIterator]();
  const pending = events.next();
  adapter.clearSession("rail");
  await expect(pending).rejects.toThrow(/closed/);
  expect(requests.map(r => r.method)).toEqual(["tools/list"]);
});

test("multiple surface templates need a target for structured data and preserve the last user prompt", async () => {
  const deleted = { version: "1.0", deleteSurface: { surfaceId: "old" } };
  const { adapter, requests } = fixture(tools, { content: [], structuredContent: { city: "Osaka" } },
    { contents: [resource([deleted, surface])] });
  const events = [];
  for await (const event of adapter.send({
    ...request, messages: [...request.messages, { role: "assistant", id: "a", content: "Looking up trains" }],
  })) events.push(event);
  expect(events).toEqual([started, a2ui(deleted), a2ui(surface), finished]);
  expect(requests[1]?.params.arguments).toEqual({ prompt: "Find a train" });
});

test("rejects unrelated function responses and respects per-call data opt-out", async () => {
  const { adapter, requests } = fixture(tools, { content: [] }, template, tools, {
    content: [], _meta: { [ui]: { messages: [answer] } },
  });
  await collect(adapter);
  await expect(adapter.sendProtocolEnvelope({
    version: "1.0", callAgentFunction: { ...fn, functionCallId: "different", surfaceId: "trip" },
  }, {
    threadId: "rail", sendDataModel: false, a2uiRendererDataModel: { version: "1.0", surfaces: { trip: {} } },
  }, new AbortController().signal)).rejects.toThrow(/function/);
  expect(requests.at(-1)?.params._meta).not.toHaveProperty("org.a2ui/rendererDataModel");
});
