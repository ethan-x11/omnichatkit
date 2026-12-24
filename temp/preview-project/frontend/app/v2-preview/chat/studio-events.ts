import { readJSON, readSSE } from "omnichatkit/adapters/classic";
import type { NormalizedStreamEvent } from "omnichatkit/core";

async function* chunks(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    try {
      await reader.cancel();
    } finally {
      reader.releaseLock();
    }
  }
}

async function* frames(body: ReadableStream<Uint8Array>, streaming: boolean): AsyncGenerator<unknown> {
  const limit = 1024 * 1024;
  if (!streaming) {
    yield await readJSON(chunks(body), limit);
    return;
  }
  for await (const { data, event } of readSSE(chunks(body), limit)) {
    if (event === "error") throw new Error("LM Studio stream failed.");
    if (data === "[DONE]") return;
    yield JSON.parse(data);
  }
  throw new Error("LM Studio disconnected before completing the reply.");
}

export async function* studioEvents(body: ReadableStream<Uint8Array>, streaming: boolean): AsyncGenerator<NormalizedStreamEvent> {
  let answered = false;
  for await (const frame of frames(body, streaming)) {
    if (!frame || typeof frame !== "object" || "error" in frame || !("choices" in frame) || !Array.isArray(frame.choices)) {
      throw new Error("Invalid LM Studio response.");
    }
    const choice = frame.choices[0];
    const message = streaming ? choice?.delta : choice?.message;
    const thought = message?.reasoning_content ?? message?.reasoning;
    const text = message?.content;
    if ((thought != null && typeof thought !== "string") || (text != null && typeof text !== "string")) {
      throw new Error("Invalid LM Studio delta.");
    }
    if (thought) yield { type: "reasoning-delta", delta: thought };
    if (text) {
      answered = true;
      yield { type: "text-delta", partId: "reply", delta: text };
    }
    if (choice?.finish_reason === "length") {
      yield { type: "error", payload: { message: "Response limit reached. Try a longer response length." } };
      return;
    }
  }
  if (!answered) throw new Error("LM Studio returned no answer.");
  yield { type: "run-finished" };
}
