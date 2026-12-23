import { validateRendererToAgent, type A2UIRendererToAgentMessage } from "../../a2ui/validation";
import type { JsonValue } from "../../core/state/types";
import type { NormalizedStreamEvent } from "../../core/stream/frames";
import type { TransportAdapter, TransportSendRequest } from "../../core/transport";

type Action = Extract<A2UIRendererToAgentMessage, { action: unknown }>["action"];
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Observers can omit a return value, including async observers.
type Transform<T> = (value: T) => T | void | Promise<T | void>;

/** Hooks run in registration order. Return a replacement, observe without returning, or throw to block delivery. */
export interface OmniChatMiddleware {
  onBeforeSend?: Transform<TransportSendRequest>;
  onStreamChunk?: Transform<NormalizedStreamEvent>;
  /** Once per tool call, at start or when a complete input arrives without a start frame. */
  onToolInvoke?: (call: Readonly<Record<string, JsonValue>>) => void | Promise<void>;
  onA2UIAction?: Transform<Action>;
  onError?: (error: unknown) => void | Promise<void>;
}

async function transform<T>(value: T, hooks: readonly OmniChatMiddleware[], select: (hook: OmniChatMiddleware) => Transform<T> | undefined) {
  for (const hook of hooks) {
    const run = select(hook);
    if (run) {
      const result = await run(value);
      if (result !== undefined) value = result;
    }
  }
  return value;
}

export function withMiddleware(adapter: TransportAdapter, hooks: readonly OmniChatMiddleware[]): TransportAdapter {
  async function report(error: unknown) {
    const failures: unknown[] = [];
    for (const hook of hooks) {
      try {
        await hook.onError?.(error);
      } catch (failure) {
        failures.push(failure);
      }
    }
    if (failures.length) throw new AggregateError([error, ...failures], "Chat error observer failed", { cause: error });
  }

  return {
    protocol: adapter.protocol,
    async *send(request) {
      const { signal } = request;
      const seen = new Set<string>();
      let reporting = false;
      try {
        signal?.throwIfAborted();
        const input = await transform(request, hooks, hook => hook.onBeforeSend);
        signal?.throwIfAborted();
        for await (const raw of adapter.send(signal ? { ...input, signal } : input)) {
          signal?.throwIfAborted();
          const event = await transform(raw, hooks, hook => hook.onStreamChunk);
          signal?.throwIfAborted();
          if (event.type === "tool-call") {
            const call = event.payload;
            if (call && typeof call === "object" && !Array.isArray(call) && typeof call.toolCallId === "string"
              && (call.type === "start" || call.type === "input-available") && !seen.has(call.toolCallId)) {
              seen.add(call.toolCallId);
              for (const hook of hooks) await hook.onToolInvoke?.(call);
            }
          } else if (event.type === "error") {
            reporting = true;
            await report(event.payload);
            reporting = false;
          }
          signal?.throwIfAborted();
          yield event;
        }
      } catch (error) {
        if (!reporting && !signal?.aborted) await report(error);
        throw error;
      }
    },
    ...(adapter.negotiateCapabilities && { negotiateCapabilities: adapter.negotiateCapabilities.bind(adapter) }),
    ...(adapter.sendProtocolEnvelope && {
      async sendProtocolEnvelope(envelope, metadata, signal) {
        try {
          signal.throwIfAborted();
          if ("action" in envelope) {
            if (!validateRendererToAgent(envelope)) throw new TypeError("Invalid action");
            const action = await transform(envelope.action, hooks, hook => hook.onA2UIAction);
            envelope = { version: "1.0", action };
            if (!validateRendererToAgent(envelope)) throw new TypeError("Invalid middleware action");
          }
          signal.throwIfAborted();
          return await adapter.sendProtocolEnvelope?.(envelope, metadata, signal);
        } catch (error) {
          if (!signal.aborted) await report(error);
          throw error;
        }
      },
    }),
  };
}
