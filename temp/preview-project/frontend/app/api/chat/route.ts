import { studio } from "../studio";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 415 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.model !== "string" || !Array.isArray(body.messages) ||
    !body.messages.every((message: { role?: string; content?: string }) =>
      (message?.role === "user" || message?.role === "assistant") && typeof message.content === "string")) {
    return new Response(null, { status: 400 });
  }
  try {
    const { model, messages, temperature, top_p, max_tokens, reasoning_effort, stream = true } = body;
    if (typeof stream !== "boolean") return new Response(null, { status: 400 });
    if (reasoning_effort !== undefined && !["off", "on", "low", "medium", "high"].includes(reasoning_effort)) {
      return new Response(null, { status: 400 });
    }
    // Native discovery uses off/on. Chat Completions accepts none or a positive effort.
    const effort = reasoning_effort === "off" ? "none" : reasoning_effort === "on" ? "high" : reasoning_effort;
    const response = await studio("/v1/chat/completions", request.signal,
      { model, messages, temperature, top_p, max_tokens, reasoning_effort: effort, stream });
    const type = stream ? "text/event-stream" : "application/json";
    if (!response.body || response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== type) {
      await response.body?.cancel();
      return new Response(null, { status: 502 });
    }
    return new Response(response.body, { headers: {
      "Content-Type": type, "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
    } });
  } catch {
    return new Response(null, { status: 502 });
  }
}
