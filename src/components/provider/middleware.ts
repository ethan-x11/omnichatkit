import { validateRendererToAgent, type A2UIRendererToAgentMessage } from "../../a2ui/validation";
import type { SessionCreateInput, SessionPatchInput, SessionStorageAdapter } from "../../core/sessions/types";
import type { CanonicalMessage, JsonValue, SurfaceState } from "../../core/state/types";
import type { NormalizedStreamEvent } from "../../core/stream/frames";
import type { TransportAdapter, TransportSendRequest } from "../../core/transport";

type Action = Extract<A2UIRendererToAgentMessage, { action: unknown }>["action"];
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- Observers can omit a return value, including async observers.
type Transform<T> = (value: T) => T | void | Promise<T | void>;

/** One write to session storage. Session titles can contain text from the first message. */
export type PersistInput = { session: SessionCreateInput | SessionPatchInput } | { messages: CanonicalMessage[] };

/** Hooks run in registration order. Return a replacement, observe without returning, or throw to block delivery. */
export interface OmniChatMiddleware {
  onBeforeSend?: Transform<TransportSendRequest>;
  /** Before session details or messages are saved. The open chat keeps the original messages. */
  onBeforePersist?: Transform<PersistInput>;
  /** Before A2UI surfaces are saved. They hold what users typed. Leave a surface out of the result to skip it. */
  onBeforePersistSurfaces?: Transform<readonly SurfaceState[]>;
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

async function report(hooks: readonly OmniChatMiddleware[], error: unknown) {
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

export function withPersistence(storage: SessionStorageAdapter, current: () => readonly OmniChatMiddleware[]): SessionStorageAdapter {
  async function prepare<T>(key: "session" | "messages", value: T): Promise<T> {
    const hooks = current();
    try {
      const input = { [key]: value } as unknown as PersistInput;
      const output = await transform(input, hooks, hook => hook.onBeforePersist);
      // Never fall back to the original value, which a hook may have meant to mask.
      if (!(key in output)) throw new TypeError("Invalid middleware write");
      return (output as unknown as Record<string, T>)[key] as T;
    } catch (error) {
      await report(hooks, error);
      throw error;
    }
  }
  async function prepareSurfaces(surfaces: readonly SurfaceState[]) {
    const hooks = current();
    try {
      const output = surfaces.length ? await transform(surfaces, hooks, hook => hook.onBeforePersistSurfaces) : surfaces;
      if (!Array.isArray(output)) throw new TypeError("Invalid middleware write");
      return output as readonly SurfaceState[];
    } catch (error) {
      await report(hooks, error);
      throw error;
    }
  }
  return {
    mode: storage.mode,
    list: params => storage.list(params),
    get: id => storage.get(id),
    delete: (id, etag) => storage.delete(id, etag),
    create: async (session, key) => storage.create(await prepare("session", session), key),
    update: async (id, patch, etag) => storage.update(id, await prepare("session", patch), etag),
    appendMessages: async (id, messages, etag) => storage.appendMessages(id, await prepare("messages", messages), etag),
    ...(storage.saveSurfaces && {
      saveSurfaces: async (id, { surfaces, removedIds }) =>
        storage.saveSurfaces?.(id, { surfaces: await prepareSurfaces(surfaces), removedIds }),
    } satisfies Pick<SessionStorageAdapter, "saveSurfaces">),
  };
}

export function withMiddleware(adapter: TransportAdapter, hooks: readonly OmniChatMiddleware[]): TransportAdapter {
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
            await report(hooks, event.payload);
            reporting = false;
          }
          signal?.throwIfAborted();
          yield event;
        }
      } catch (error) {
        if (!reporting && !signal?.aborted) await report(hooks, error);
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
          if (!signal.aborted) await report(hooks, error);
          throw error;
        }
      },
    }),
  };
}
