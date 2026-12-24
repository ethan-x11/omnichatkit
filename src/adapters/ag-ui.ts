import { validateAgentToRenderer, validateRendererToAgent } from "../a2ui/validation";
import type { JsonValue } from "../core/state/types";
import type { NormalizedStreamEvent } from "../core/stream/frames";
import type { A2UIAgentToRendererMessage, TransportAdapter } from "../core/transport";
import { frameLimit, post, type HttpOptions } from "./http";
import { parseJSON, readJSON, readSSE } from "./sse";

export interface AGUIAdapterOptions extends HttpOptions {
  /** POST { envelope, metadata } here for non-turn A2UI requests. Defaults to url. */
  envelopeUrl?: string;
}

export interface AGUIAdapter extends TransportAdapter {
  readonly protocol: "ag-ui";
  sendProtocolEnvelope: NonNullable<TransportAdapter["sendProtocolEnvelope"]>;
}

function required(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid AG-UI field");
  return value;
}

function agentMessages(value: unknown): A2UIAgentToRendererMessage[] {
  const messages: unknown[] = Array.isArray(value) ? value : [value];
  if (!messages.every(validateAgentToRenderer)) throw new Error("Invalid agent A2UI message");
  return messages;
}

function normalize(value: unknown, name: string, toolName: string | undefined, calls: Map<string, boolean>): NormalizedStreamEvent[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid AG-UI event");
  const frame = value as Record<string, JsonValue>;
  const type = required(frame.type ?? name);
  switch (type) {
    case "RUN_STARTED": return [{ type: "run-started" }];
    case "RUN_FINISHED": return [{ type: "run-finished" }];
    case "RUN_ERROR": return [{ type: "error", payload: {
      code: required(frame.code ?? "RUN_ERROR"), message: required(frame.message),
    } }];
    case "TEXT_MESSAGE_CONTENT":
      if (typeof frame.delta !== "string") throw new Error("Invalid AG-UI text delta");
      return [{ type: "text-delta", partId: required(frame.messageId), delta: frame.delta }];
    case "TOOL_CALL_START": {
      const toolCallId = required(frame.toolCallId);
      const toolCallName = required(frame.toolCallName);
      if (toolCallName === toolName) calls.set(toolCallId, false);
      return [{ type: "tool-call", payload: {
        type: "start", toolCallId, toolName: toolCallName,
        ...(frame.parentMessageId != null && { parentMessageId: required(frame.parentMessageId) }),
      } }];
    }
    case "TOOL_CALL_ARGS": {
      if (typeof frame.delta !== "string") throw new Error("Invalid AG-UI tool delta");
      const toolCallId = required(frame.toolCallId);
      if (frame.delta && calls.has(toolCallId)) calls.set(toolCallId, true);
      return [{ type: "tool-call", payload: {
        type: "input-delta", toolCallId, delta: frame.delta,
      } }];
    }
    case "TOOL_CALL_END": {
      const toolCallId = required(frame.toolCallId);
      return [{ type: "tool-call", payload: calls.get(toolCallId) === false
        ? { type: "input-available", toolCallId, input: {} } : { type: "input-end", toolCallId } }];
    }
    case "TOOL_CALL_RESULT":
      if (typeof frame.toolCallId !== "string" || !calls.delete(frame.toolCallId) || frame.content === undefined) return [];
      return [{ type: "tool-call", payload: {
        type: "output-available", toolCallId: frame.toolCallId, output: frame.content,
      } }];
    case "STATE_DELTA":
      if (!Array.isArray(frame.delta)) throw new Error("Invalid AG-UI state delta");
      return [{ type: "state-delta", payload: frame.delta }];
    case "CUSTOM":
      if (required(frame.name).toLowerCase() !== "a2ui") return [];
      return agentMessages(frame.value).map(payload => ({ type: "a2ui", payload }));
    default: return [];
  }
}

export function createAGUIAdapter(options: AGUIAdapterOptions): AGUIAdapter {
  const maxFrameBytes = frameLimit(options);
  required(options.url);
  if (options.envelopeUrl !== undefined) required(options.envelopeUrl);
  return {
    protocol: "ag-ui",
    async *send({ threadId, runId, messages, state, tools = [], context = [], forwardedProps = {}, signal, a2ui }) {
      // Track only opted-in calls, including whether argument chunks arrived, within this run.
      const calls = new Map<string, boolean>();
      const payload = { threadId: required(threadId), runId: required(runId), messages, state, tools, context, forwardedProps };
      for await (const { data, event } of readSSE(post("AG-UI", options, payload, signal, true), maxFrameBytes)) {
        for (const item of normalize(parseJSON(data), event, a2ui?.toolName, calls)) {
          yield item;
          if (item.type === "run-finished" || item.type === "error") return;
          if (signal?.aborted) throw new Error("AG-UI request aborted");
        }
      }
      throw new Error("AG-UI stream ended before RUN_FINISHED");
    },
    async sendProtocolEnvelope(envelope, metadata, signal) {
      if (!validateRendererToAgent(envelope)) throw new Error("Invalid renderer A2UI message");
      const target = { ...options, url: options.envelopeUrl ?? options.url };
      const result = await readJSON(post("AG-UI", target, { envelope, metadata }, signal, false), maxFrameBytes);
      if (result !== undefined) return agentMessages(result);
    },
  };
}
