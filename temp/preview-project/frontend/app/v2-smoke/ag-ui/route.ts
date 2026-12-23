// Fixed events keep this transport demo independent of any inference service.
export async function POST(request: Request) {
  const input: unknown = await request.json();
  if (!input || typeof input !== "object") return new Response(null, { status: 400 });
  if ("envelope" in input) {
    const action = input.envelope;
    if (!action || typeof action !== "object" || !("action" in action)) return new Response(null, { status: 400 });
    return Response.json([{
      version: "1.0", updateDataModel: { surfaceId: "trip", path: "/platform", value: "Platform 4" },
    }]);
  }
  if (!("threadId" in input) || !("runId" in input)) return new Response(null, { status: 400 });

  const ids = { threadId: input.threadId, runId: input.runId };
  const text = { type: "TEXT_MESSAGE_CONTENT", messageId: "reply" };
  const events = [
    { type: "RUN_STARTED", ...ids },
    { type: "TEXT_MESSAGE_START", messageId: "reply", role: "assistant" },
    { ...text, delta: "Your train" },
    { ...text, delta: " to Kyoto" },
    { type: "TOOL_CALL_START", toolCallId: "schedule", toolCallName: "lookupTrain", parentMessageId: "reply" },
    { type: "TOOL_CALL_ARGS", toolCallId: "schedule", delta: '{"city":' },
    { type: "TOOL_CALL_ARGS", toolCallId: "schedule", delta: '"Kyoto"}' },
    { type: "TOOL_CALL_END", toolCallId: "schedule" },
    { type: "STATE_DELTA", delta: [{ op: "add", path: "/departure", value: "09:00" }] },
    { ...text, delta: " leaves at 09:00." },
    { type: "TEXT_MESSAGE_END", messageId: "reply" },
    { type: "CUSTOM", name: "a2ui", value: {
      version: "1.0", createSurface: {
        surfaceId: "trip", catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
      },
    } },
    { type: "RUN_FINISHED", ...ids },
  ];
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval>;
  let index = 0;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      timer = setInterval(() => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(events[index++])}\n\n`));
        if (index === events.length) {
          clearInterval(timer);
          controller.close();
        }
      }, 130);
    },
    cancel() { clearInterval(timer); },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}
