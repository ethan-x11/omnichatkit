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
    const { model, messages, temperature, top_p, max_tokens, reasoning_effort } = body;
    if (reasoning_effort !== undefined && !["low", "medium", "high"].includes(reasoning_effort)) {
      return new Response(null, { status: 400 });
    }
    const response = await studio("/v1/chat/completions", request.signal,
      { model, messages, temperature, top_p, max_tokens, reasoning_effort, stream: false });
    const text = response.choices?.[0]?.message?.content;
    if (typeof text === "string") return new Response(text, { headers: { "Content-Type": "text/plain" } });
    return new Response(null, { status: 502 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
