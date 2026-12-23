import {
  validateAgentToRenderer, validateRendererCapabilities, validateRendererDataModel, validateRendererToAgent,
} from "../a2ui/schemas/generated/validators";
import type { JsonValue } from "../core/state/types";
import type { NormalizedStreamEvent } from "../core/stream/frames";
import type { A2UIAgentToRendererMessage, A2UIOutboundMetadata, TransportAdapter } from "../core/transport";
import { frameLimit, post, type HttpOptions } from "./http";
import { parseJSON, readJSON, readSSE } from "./sse";

const extension = "https://a2ui.org/a2a-extension/a2ui/v1.0";
const mimeType = "application/a2ui+json";
const basicCatalog = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

export interface A2AAdapterOptions extends HttpOptions {
  /** Use SendMessage for turns when the agent does not support SendStreamingMessage. */
  streaming?: boolean;
  rendererCapabilities?: A2UIOutboundMetadata;
  /** Enable only after negotiating inline catalog support or explicitly opting in. */
  includeInlineCatalogs?: boolean;
  /** Supply only consenting surfaces in metadata.a2uiRendererDataModel. Off by default. */
  sendDataModel?: boolean;
}

export interface A2AAdapter extends TransportAdapter {
  readonly protocol: "a2a";
  sendProtocolEnvelope: NonNullable<TransportAdapter["sendProtocolEnvelope"]>;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function required(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid A2A field");
  return value;
}

function capabilities(options: A2AAdapterOptions) {
  const supplied = options.rendererCapabilities ?? { "1.0": { supportedCatalogIds: [basicCatalog] } };
  if (!validateRendererCapabilities(supplied)) throw new Error("Invalid A2UI renderer capabilities");
  const version = { ...supplied["1.0"] as Record<string, JsonValue> };
  if (!options.includeInlineCatalogs) delete version.inlineCatalogs;
  return { "1.0": version };
}

function resultOf(response: unknown, id: string) {
  if (!record(response) || response.jsonrpc !== "2.0" || response.id !== id) {
    throw new Error("Invalid A2A RPC response");
  }
  if (record(response.error) && typeof response.error.code === "number") {
    throw new Error("A2A RPC error (" + String(response.error.code) + ")");
  }
  if (!record(response.result)) throw new Error("Missing A2A result");
  return response.result;
}

type Content = { type: "text-delta"; partId: string; delta: string } |
  { type: "a2ui"; payload: A2UIAgentToRendererMessage };

function parts(source: unknown, fallback: string): Content[] {
  if (!record(source) || !Array.isArray(source.parts)) throw new Error("Invalid A2A parts");
  const partId = required(source.messageId ?? source.artifactId ?? fallback);
  const events: Content[] = [];
  for (const part of source.parts as unknown[]) {
    if (!record(part)) throw new Error("Invalid A2A part");
    if (record(part.metadata) && part.metadata.mimeType === mimeType) {
      if (!Array.isArray(part.data) || !part.data.every(item => validateAgentToRenderer(item))) {
        throw new Error("Invalid A2UI DataPart");
      }
      for (const payload of part.data as A2UIAgentToRendererMessage[]) events.push({ type: "a2ui", payload });
    } else if (typeof part.text === "string") {
      events.push({ type: "text-delta", partId, delta: part.text });
    }
  }
  return events;
}

function decode(response: unknown, id: string) {
  const result = resultOf(response, id);
  if (result.message !== undefined) return { content: parts(result.message, id), done: true };
  if (record(result.artifactUpdate)) {
    return { content: parts(result.artifactUpdate.artifact, id), done: false };
  }
  const task = result.task ?? result.statusUpdate;
  if (!record(task) || !record(task.status)) throw new Error("Invalid A2A task");
  const state = required(task.status.state);
  if (["TASK_STATE_FAILED", "TASK_STATE_CANCELED", "TASK_STATE_REJECTED"].includes(state)) {
    throw new Error("A2A task ended with " + state);
  }
  const content = task.status.message === undefined ? [] : parts(task.status.message, id);
  if (task.artifacts !== undefined) {
    if (!Array.isArray(task.artifacts)) throw new Error("Invalid A2A artifacts");
    for (const artifact of task.artifacts) content.push(...parts(artifact, id));
  }
  const done = ["TASK_STATE_COMPLETED", "TASK_STATE_INPUT_REQUIRED", "TASK_STATE_AUTH_REQUIRED"].includes(state);
  return { content, done };
}

/** A2A 1.0 JSON-RPC. The latest user message is sent in the context identified by threadId. */
export function createA2AAdapter(options: A2AAdapterOptions): A2AAdapter {
  required(options.url);
  const limit = frameLimit(options);
  const streaming = options.streaming ?? true;
  const renderer = capabilities(options);
  const headers = { ...options.headers, "A2A-Version": "1.0", "X-A2A-Extensions": extension };
  const http = { ...options, headers };

  async function* responses(chunks: AsyncIterable<Uint8Array>) {
    if (streaming) {
      for await (const { data } of readSSE(chunks, limit)) yield parseJSON(data);
    } else {
      yield await readJSON(chunks, limit);
    }
  }

  function request(
    stream: boolean, id: string, messageId: string, threadId: string, content: JsonValue,
    metadata: A2UIOutboundMetadata = {},
  ) {
    const data = options.sendDataModel && metadata.sendDataModel !== false ? metadata.a2uiRendererDataModel : undefined;
    if (data !== undefined && !validateRendererDataModel(data)) throw new Error("Invalid A2UI renderer data model");
    return {
      jsonrpc: "2.0", id, method: stream ? "SendStreamingMessage" : "SendMessage",
      params: {
        metadata: { "X-A2A-Extensions": extension },
        message: {
          contextId: required(threadId), messageId: required(messageId), role: "ROLE_USER", parts: [content],
          metadata: { a2uiRendererCapabilities: renderer, ...(data !== undefined && { a2uiRendererDataModel: data }) },
        },
      },
    };
  }

  return {
    protocol: "a2a",
    async *send({ threadId, runId, messages, metadata, signal }): AsyncGenerator<NormalizedStreamEvent> {
      const message = messages.at(-1);
      if (message?.role !== "user") throw new Error("Expected an A2A user message");
      const payload = request(streaming, required(runId), message.id, threadId, { text: required(message.content) }, metadata);
      const chunks = post("A2A", http, payload, signal, streaming);
      let started = false;
      for await (const response of responses(chunks)) {
        const reply = decode(response, runId);
        if (!started) {
          started = true;
          yield { type: "run-started" };
        }
        for (const event of reply.content) {
          if (signal?.aborted) throw new Error("A2A request aborted");
          yield event;
        }
        if (signal?.aborted) throw new Error("A2A request aborted");
        if (reply.done) {
          yield { type: "run-finished" };
          return;
        }
      }
      throw new Error("A2A request ended before a terminal response");
    },
    async sendProtocolEnvelope(envelope, metadata, signal) {
      if (!validateRendererToAgent(envelope)) throw new Error("Invalid renderer A2UI message");
      const host = globalThis as unknown as { crypto: { randomUUID(): string } };
      const id = required(metadata.messageId ?? host.crypto.randomUUID());
      const content = { data: [envelope], metadata: { mimeType } };
      const payload = request(false, id, id, required(metadata.threadId), content, metadata);
      const response = await readJSON(post("A2A", http, payload, signal, false), limit);
      if (response === undefined) return;
      const reply = decode(response, id);
      if (!reply.done) throw new Error("A2A request ended before a terminal response");
      return reply.content.flatMap(event => event.type === "a2ui" ? [event.payload] : []);
    },
  };
}
