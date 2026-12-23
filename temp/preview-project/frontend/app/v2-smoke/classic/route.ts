// Two local contracts exercise a Vercel UI stream and a legacy REST response.
export async function POST(request: Request) {
  const body: unknown = await request.json();
  if (!body || typeof body !== "object" || !("model" in body)) return new Response(null, { status: 400 });
  if (body.model === "guide" && "query" in body && body.query === "Which platform?") {
    return Response.json({ results: [{ reply: "Platform 4" }] });
  }
  if (body.model !== "quick" || !("messages" in body) || !Array.isArray(body.messages) ||
      !body.messages[0]?.parts?.[0]?.text) return new Response(null, { status: 400 });

  const encoder = new TextEncoder();
  const event = (frame: unknown) => encoder.encode(`data: ${JSON.stringify(frame)}\n\n`);
  const text = { type: "text-delta", id: "reply" };
  let timer: ReturnType<typeof setTimeout>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(event({ type: "start", messageId: "answer" }));
      controller.enqueue(event({ type: "text-start", id: text.id }));
      controller.enqueue(event({ ...text, delta: "Kyoto Express" }));
      // Leave a window for confirming an interruption or queuing a switch.
      timer = setTimeout(() => {
        controller.enqueue(event({ ...text, delta: " departs at 09:00." }));
        controller.enqueue(event({ type: "text-end", id: text.id }));
        controller.enqueue(event({ type: "finish", finishReason: "stop" }));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      }, 3200);
    },
    cancel() { clearTimeout(timer); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream", "x-vercel-ai-ui-message-stream": "v1", "Cache-Control": "no-store",
  } });
}
