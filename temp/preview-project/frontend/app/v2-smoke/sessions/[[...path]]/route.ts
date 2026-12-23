import type { SessionRecord, SessionSnapshot } from "omnichatkit/core";

// Stateless fixture. Another editor renames the trip after the first message is saved.
type Context = { params: Promise<{ path?: string[] }> };
const trip: SessionRecord = {
  id: "trip", title: "Kyoto", createdAtMs: 1, updatedAtMs: 1, pinned: false,
  archived: false, tags: [], modelId: null, modelParameters: {},
};

export async function POST(request: Request, { params }: Context) {
  const path = (await params).path?.join("/");
  if (!request.headers.get("Idempotency-Key")) return new Response(null, { status: 400 });
  if (!path) {
    const input: unknown = await request.json();
    if (!input || typeof input !== "object" || !("title" in input)) return new Response(null, { status: 400 });
    const copy = input.title === "Kyoto by night";
    const session = copy ? { ...trip, title: "Kyoto by night", id: "copy" } : trip;
    return Response.json(session, { status: 201, headers: { ETag: '"1"' } });
  }
  if (path !== "trip/messages" && path !== "copy/messages") return new Response(null, { status: 404 });
  if (request.headers.get("If-Match") !== '"1"') return new Response(null, { status: 412 });
  return new Response(null, { status: 204, headers: { ETag: '"2"' } });
}

export async function PATCH(request: Request, { params }: Context) {
  if ((await params).path?.join("/") !== "trip") return new Response(null, { status: 404 });
  return new Response(null, { status: request.headers.get("If-Match") === '"2"' ? 412 : 400 });
}

export async function GET(_request: Request, { params }: Context) {
  if ((await params).path?.join("/") !== "trip") return new Response(null, { status: 404 });
  const snapshot: SessionSnapshot = {
    session: { ...trip, title: "Kyoto in spring", updatedAtMs: 3 },
    messages: [{
      id: "first", role: "user", sessionId: "trip", parentId: null, createdAtMs: 2,
      parts: [{ type: "text", id: "text", text: "Kyoto", isStreaming: false }],
    }],
  };
  return Response.json(snapshot, { headers: { ETag: '"3"' } });
}
