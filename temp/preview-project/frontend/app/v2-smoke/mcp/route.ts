const ui = "org.a2ui/ui";
const catalogId = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const update = (value: string) => ({
  version: "1.0", updateDataModel: { surfaceId: "seats", path: "/choice", value },
});

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A stateless local MCP server for the preview. Only the two sample layouts are available.
export async function POST(request: Request) {
  const body: unknown = await request.json();
  if (!object(body) || body.jsonrpc !== "2.0" || typeof body.id !== "string" ||
      request.headers.get("Mcp-Method") !== body.method || !object(body.params) || !object(body.params._meta)) {
    return new Response(null, { status: 400 });
  }
  const params = body.params;
  const meta = body.params._meta;
  const client = meta["io.modelcontextprotocol/clientCapabilities"];
  if (!object(client) || !object(client.extensions) || !object(client.extensions[ui]) ||
      !object(client.extensions[ui].rendererCapabilities)) return new Response(null, { status: 400 });

  const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id: body.id, result });
  if (body.method === "server/discover") {
    const agentCapabilities = { "1.0": { supportedCatalogIds: [catalogId] } };
    return reply({ capabilities: { tools: {}, resources: {}, extensions: { [ui]: { agentCapabilities } } } });
  }
  if (body.method === "tools/list") {
    const inputSchema = { type: "object" };
    return reply({ tools: [
      { name: "seats", inputSchema },
      { name: "a2ui_action", inputSchema, _meta: { [ui]: { visibility: ["app"] } } },
    ] });
  }
  if (body.method === "resources/read" && (params.uri === "a2ui://seats" || params.uri === "a2ui://legacy-seats")) {
    const createSurface = { surfaceId: "seats", catalogId, sendDataModel: true };
    return reply({ contents: [{
      uri: params.uri, mimeType: "application/a2ui+json", text: JSON.stringify([{ version: "1.0", createSurface }]),
    }] });
  }
  if (body.method === "tools/call" && object(params.arguments)) {
    if (params.name === "seats") {
      const legacy = { ui: { resourceUri: "a2ui://legacy-seats" } };
      const _meta = params.arguments.prompt === "legacy" ? legacy : { ...legacy, [ui]: { resourceUri: "a2ui://seats" } };
      return reply({ _meta, content: [{ type: "resource", resource: {
        uri: "a2ui://availability", mimeType: "application/a2ui+json",
        text: JSON.stringify([update("Window and aisle available")]),
      } }] });
    }
    const model = meta["org.a2ui/rendererDataModel"];
    if (params.name === "a2ui_action" && params.arguments.name === "window" && params.arguments.surfaceId === "seats" &&
        object(model) && object(model.surfaces) && object(model.surfaces.seats) && model.surfaces.seats.car === 2) {
      return reply({ content: [], _meta: { [ui]: { messages: [update("Window seat 12A")] } } });
    }
  }
  return Response.json({ jsonrpc: "2.0", id: body.id, error: { code: -32602, message: "Unknown sample request" } });
}
