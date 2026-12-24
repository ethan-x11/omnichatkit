import type { NormalizedStreamEvent } from "../core/stream/frames";
import type { TransportAdapter } from "../core/transport";
import { dataFrames, uiFrame } from "./classic-frames";
import { identifier, requestBody, responseText, type ChatApiSchema } from "./classic-schema";
import { frameLimit, openPost, type HttpOptions } from "./http";
import { parseJSON, readJSON, readSSE } from "./sse";

export type { ChatApiSchema } from "./classic-schema";
export { readJSON, readSSE } from "./sse";

export interface ClassicAdapterOptions extends HttpOptions {
  /** Supply legacy request and/or response mapping for custom REST and SSE endpoints. */
  chatApiSchema?: ChatApiSchema;
}

export interface ClassicAdapter extends TransportAdapter {
  readonly protocol: "classic";
}

export function createClassicAdapter(options: ClassicAdapterOptions): ClassicAdapter {
  identifier(options.url);
  const limit = frameLimit(options);
  const schema = options.chatApiSchema;
  const content = responseText(schema?.apiResponseSchema);

  async function* events(
    chunks: AsyncIterable<Uint8Array>, sse: boolean, dataStream: boolean, partId: string,
  ): AsyncGenerator<NormalizedStreamEvent> {
    if (dataStream) {
      yield* dataFrames(chunks, limit, partId);
    } else if (sse) {
      for await (const { data } of readSSE(chunks, limit)) {
        if (data === "[DONE]") {
          yield { type: "run-finished" };
          return;
        }
        if (!data) continue;
        const frame = parseJSON(data);
        if (schema?.apiResponseSchema) yield { type: "text-delta", partId, delta: content(frame) };
        else yield* uiFrame(frame);
      }
    } else {
      yield { type: "text-delta", partId, delta: content(await readJSON(chunks, limit)) };
    }
  }

  return {
    protocol: "classic",
    async *send(request) {
      const { signal } = request;
      const partId = identifier(request.runId);
      const body = requestBody(request, schema);
      for await (const { chunks, sse, dataStream } of openPost("Classic", options, body, signal, "auto")) {
        yield { type: "run-started" };
        for await (const item of events(chunks, sse, dataStream, partId)) {
          if (signal?.aborted) throw new Error("Classic request aborted");
          yield item;
          if (item.type === "error" || item.type === "run-finished") return;
        }
        if (dataStream || (sse && !schema?.apiResponseSchema)) throw new Error("Incomplete Classic stream");
        yield { type: "run-finished" };
      }
    },
  };
}
