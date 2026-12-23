const extension = "https://a2ui.org/a2a-extension/a2ui/v1.0";
const mimeType = "application/a2ui+json";

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// This fixture checks the wire contract and keeps no server-side state.
export async function POST(request: Request) {
  const body: unknown = await request.json();
  if (request.headers.get("X-A2A-Extensions") !== extension || !object(body) || body.jsonrpc !== "2.0" ||
      !object(body.params) || !object(body.params.metadata) || body.params.metadata["X-A2A-Extensions"] !== extension ||
      !object(body.params.message) || !object(body.params.message.metadata) ||
      !object(body.params.message.metadata.a2uiRendererCapabilities) || !Array.isArray(body.params.message.parts)) {
    return new Response(null, { status: 400 });
  }
  const rpc = (result: unknown) => ({ jsonrpc: "2.0", id: body.id, result });
  const part: unknown = body.params.message.parts[0];
  if (!object(part)) return new Response(null, { status: 400 });
  if (body.method === "SendStreamingMessage") {
    const sync = part.text === "Load pass with sync";
    const events = [
      { task: { id: "fare", status: { state: "TASK_STATE_WORKING" } } },
      { artifactUpdate: { artifact: { artifactId: "pass", parts: [
        { text: "Kyoto day pass" },
        { metadata: { mimeType }, data: [{ version: "1.0", createSurface: {
          surfaceId: "pass", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
          sendDataModel: sync,
        } }] },
      ] } } },
      { statusUpdate: { status: { state: "TASK_STATE_COMPLETED" } } },
    ];
    const stream = events.map(event => `data: ${JSON.stringify(rpc(event))}\n\n`).join("");
    return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
  }

  if (body.method !== "SendMessage" || !object(part.metadata) || part.metadata.mimeType !== mimeType ||
      !Array.isArray(part.data) || part.data[0]?.action?.name !== "fare") return new Response(null, { status: 400 });
  const model = body.params.message.metadata.a2uiRendererDataModel;
  const synced = object(model) && object(model.surfaces) && object(model.surfaces.pass) && model.surfaces.pass.passengers === 2;
  const value = synced ? "2 passengers · ¥2,200" : "Passenger count stayed local";
  return Response.json(rpc({ message: { role: "ROLE_AGENT", messageId: "quote", parts: [{
    metadata: { mimeType }, data: [{ version: "1.0", updateDataModel: { surfaceId: "pass", path: "/fare", value } }],
  }] } }));
}
