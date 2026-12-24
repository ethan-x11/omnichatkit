import { readSSE } from "omnichatkit/adapters/classic";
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

export async function* studioEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<NormalizedStreamEvent> {
  let answered = false;
  for await (const { data, event } of readSSE(chunks(body), 1024 * 1024)) {
    if (data === "[DONE]") {
      if (!answered) throw new Error("LM Studio returned no answer.");
      yield { type: "run-finished" };
      return;
    }
    const frame = JSON.parse(data);
    if (event === "error" || frame?.error || !Array.isArray(frame?.choices)) {
      throw new Error("Invalid LM Studio stream.");
    }
    const choice = frame.choices[0];
    const thought = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning;
    const text = choice?.delta?.content;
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
  throw new Error("LM Studio disconnected before completing the reply.");
}
