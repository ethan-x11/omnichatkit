import { expect, test, vi } from "vitest";
import { createOmniChatHandler, MacroExpander, type MacroDefinition } from "../../../src/server";

const basic = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const call = { id: "root", component: "Ticket", destination: { "@path": "/city" } };
const create = { version: "1.0", createSurface: { surfaceId: "trip", components: [call], dataModel: { city: "Kyoto" } } };
const update = { version: "1.0", updateComponents: { surfaceId: "trip", components: [call] } };
const remove = { version: "1.0", deleteSurface: { surfaceId: "trip" } };
const ticket: MacroDefinition = {
  name: "Ticket",
  properties: { destination: { $ref: "common_types.json#/$defs/DynamicString" } },
  required: ["destination"],
  expand: ({ id, destination }) => [
    { id: id + "_title", component: "Text", text: destination ?? "" },
    { id, component: "Card", child: id + "_title" },
  ],
};
const flat = [
  { id: "root_title", component: "Text", text: call.destination },
  { id: "root", component: "Card", child: "root_title" },
];

test("injects only matching JSON schemas into a copy of the inference catalog", () => {
  const expander = new MacroExpander([ticket, { ...ticket, name: "Fare", catalogId: "other" }]);
  const catalog = { catalogId: basic, components: { Text: { type: "object" } } };
  const prompt = expander.injectSchemas(catalog);
  expect(prompt.components).toEqual({
    ...catalog.components,
    Ticket: { type: "object", properties: { component: { const: "Ticket" }, ...ticket.properties },
      required: ["component", "destination"] },
  });
  expect(catalog.components).not.toHaveProperty("Ticket");
  expect(expander.injectSchemas({ catalogId: "other" }).components).toHaveProperty("Fare");
  expect(expander.injectSchemas({ catalogId: "unrelated" }).components).toEqual({});
  expect(() => expander.injectSchemas(prompt)).toThrow(/collision/);
  expect(() => new MacroExpander([ticket, ticket])).toThrow(/duplicate/i);
  expect(() => new MacroExpander([{ ...ticket, name: "bad name" }])).toThrow();
});

test("isolates session catalogs and preserves inline data and bindings across turns", () => {
  const a = new MacroExpander([ticket]);
  const b = new MacroExpander([ticket]);
  expect(a.transformToTransport(create)).toEqual({
    version: "1.0", createSurface: { ...create.createSurface, components: flat },
  });
  expect(create.createSurface.components).toEqual([call]);
  expect(a.surfaceCatalogs.get("trip")).toBe(basic);
  expect(() => b.transformToTransport(update)).toThrow();
  expect(a.transformToTransport(update)).toEqual({ ...update, updateComponents: { surfaceId: "trip", components: flat } });
  expect(() => a.transformToTransport(create)).toThrow();
  const model = { version: "1.0", updateDataModel: { surfaceId: "trip", value: { city: "Tokyo" } } };
  expect(a.transformToTransport(model)).toEqual(model);
  expect(a.transformToTransport(remove)).toEqual(remove);
  expect(a.surfaceCatalogs.size).toBe(0);
  expect(() => a.transformToTransport(update)).toThrow();
  expect(() => a.transformToTransport(remove)).toThrow();
});

test("resolves per-component overrides and leaves unrelated catalog components alone", () => {
  const expander = new MacroExpander([{ ...ticket, catalogId: "custom" }]);
  expect(expander.transformToTransport(create)).toEqual(create);
  const overridden = { ...call, "@catalogId": "custom" };
  expect(expander.transformToTransport({ ...update, updateComponents: { surfaceId: "trip", components: [overridden] } }))
    .toMatchObject({ updateComponents: { components: flat } });
  expander.transformToTransport(remove);
  expander.transformToTransport({ version: "1.0", createSurface: { surfaceId: "trip", catalogId: "custom" } });
  expect(expander.transformToTransport(update)).toMatchObject({ updateComponents: { components: flat } });
});

test("rejects invalid inputs and failed expansions without committing state", () => {
  for (const expand of [
    () => [],
    () => [{ id: "other", component: "Text" }],
    () => [call],
    () => [...flat, ...flat],
    () => [{ id: "root", component: "Surface" }],
    () => [{ id: "root", component: "Text", text: Infinity }],
  ]) {
    const expander = new MacroExpander([{ ...ticket, expand }]);
    expect(() => expander.transformToTransport(create)).toThrow();
    expect(expander.surfaceCatalogs.size).toBe(0);
  }
  const expander = new MacroExpander([ticket]);
  expect(() => expander.transformToTransport({ ...create, version: "0.9" })).toThrow();
  expect(() => expander.transformToTransport({ version: "1.0", createSurface: {
    surfaceId: "trip", components: [{ id: "root", component: "Ticket" }],
  } })).toThrow();
  expect(expander.surfaceCatalogs.size).toBe(0);
});

test("the proxy selects the authenticated session after validation and expands streamed events", async () => {
  const expander = new MacroExpander([ticket]);
  const resolve = vi.fn(() => expander);
  const handler = createOmniChatHandler({
    backendUrl: "https://agent.example", macroExpander: resolve, identitySigningKey: "k".repeat(32),
    authenticate: () => ({ userId: "alice", tenantId: "company", roles: [] }),
  });
  const event = JSON.stringify({ type: "CUSTOM", name: "a2ui", value: [create, update], label: "京都" });
  const bytes = new TextEncoder().encode(": hello\r\n\r\nevent: CUSTOM\r\ndata: " + event + "\r\n\r\ndata: [DONE]\n\n");
  vi.stubGlobal("fetch", () => new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }), { headers: { "content-type": "text/event-stream", etag: "old", "content-length": String(bytes.length) } }));
  try {
    const url = "https://host.example/api/chat";
    expect((await handler(new Request(url, { method: "POST", body: "{" }))).status).toBe(400);
    expect(resolve).not.toHaveBeenCalled();
    const response = await handler(new Request(url));
    expect(resolve).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ identity: { userId: "alice", tenantId: "company", roles: [] } }));
    expect(response.headers.has("content-length")).toBe(false);
    expect(response.headers.has("etag")).toBe(false);
    const result = await response.text();
    expect(result).toContain("event: CUSTOM");
    expect(result).toContain(": hello");
    expect(result).toContain("data: [DONE]");
    expect(result).toContain("京都");
    expect(result).not.toContain("Ticket");
    expect(result).toContain(JSON.stringify(flat));
  } finally {
    vi.unstubAllGlobals();
  }
});

test("custom argument validation and ID checks roll back a whole batch", () => {
  const expander = new MacroExpander([{ ...ticket, required: [], validate: () => false }]);
  expect(() => expander.transformToTransport(create)).toThrow(/arguments/);
  const demo = new MacroExpander([{ name: "Badge", properties: {}, expand: ({ id }) => [{ id, component: "Text" }] }]);
  expect(demo.injectSchemas({ catalogId: basic })).toMatchObject({ components: { Badge: { required: ["component"] } } });
  const initial = { version: "1.0", createSurface: { surfaceId: "trip" } };
  const duplicate = { version: "1.0", updateComponents: { surfaceId: "trip", components: [
    { id: "root", component: "Badge" }, { id: "root", component: "Text" },
  ] } };
  expect(() => demo.transformBatch([initial, duplicate])).toThrow(/Duplicate/);
  expect(demo.surfaceCatalogs.size).toBe(0);
});

async function proxy(body: BodyInit, type: string, expander = new MacroExpander([ticket])) {
  const handle = createOmniChatHandler({ backendUrl: "https://agent.example", macroExpander: () => expander });
  vi.stubGlobal("fetch", () => new Response(body, { headers: { "content-type": type } }));
  try {
    return await handle(new Request("https://host.example/api/chat"));
  } finally {
    vi.unstubAllGlobals();
  }
}

test("streams the first NDJSON record before EOF and processes an unterminated final record", async () => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(controller) { source = controller; } });
  const encoder = new TextEncoder();
  const reader = (await proxy(body, "application/x-ndjson; charset=utf-8")).body?.getReader();
  if (!reader) throw new Error("Missing stream");
  source.enqueue(encoder.encode(JSON.stringify(create) + "\n"));
  const first = new TextDecoder().decode((await reader.read()).value);
  expect(JSON.parse(first)).toMatchObject({ createSurface: { components: flat } });
  source.enqueue(encoder.encode(JSON.stringify({ type: "data-a2ui", data: update })));
  source.close();
  const last = new TextDecoder().decode((await reader.read()).value);
  expect(JSON.parse(last)).toMatchObject({ data: { updateComponents: { components: flat } } });
  expect((await reader.read()).done).toBe(true);
});

test("preserves non-A2UI events and rewrites multiline SSE and JSON batches", async () => {
  const other = 'data: {"type":"RUN_STARTED"}\n\n';
  const data = JSON.stringify(create, null, 2).split("\n").map(line => "data: " + line).join("\n");
  const streamed = await proxy(other + data + "\n\n", "text/event-stream");
  expect(await streamed.text()).toBe(other + "data: " + JSON.stringify({
    ...create, createSurface: { ...create.createSurface, components: flat },
  }) + "\n\n");
  const response = await proxy(JSON.stringify([create, update, remove]), "application/a2ui+json");
  expect(await response.json()).toMatchObject([
    { createSurface: { components: flat } }, { updateComponents: { components: flat } }, remove,
  ]);
  const plain = "no framing";
  expect(await (await proxy(plain, "text/plain")).text()).toBe(plain);
  const custom = JSON.stringify({ name: "A2UI", value: create });
  const final = await proxy("event: CUSTOM\ndata: " + custom, "text/event-stream");
  expect(await final.text()).toContain(JSON.stringify(flat));
});

test("malformed or oversized frames fail without forwarding invalid output", async () => {
  for (const [body, type] of [
    [JSON.stringify({ ...create, version: "0.9" }), "application/json"],
    ['{"version":', "application/jsonl"],
    ["a".repeat(2 * 1024 * 1024 + 1), "application/ndjson"],
  ] as const) {
    const expander = new MacroExpander([ticket]);
    await expect((await proxy(body, type, expander)).text()).rejects.toThrow();
    expect(expander.surfaceCatalogs.size).toBe(0);
  }
});
