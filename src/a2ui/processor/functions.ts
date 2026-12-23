import { SurfaceDataModel } from "../data-model/surface";
import { resolve, type RoutedContext } from "../expressions/evaluate";
import { isBasic, runBasic, type BasicOptions } from "../functions/basic";
import {
  validateRendererToAgent, type A2UIAgentToRendererMessage, type A2UIRendererToAgentMessage,
  type A2UIValue, type FunctionCall, type FunctionResponse,
  type RendererCapabilities, type RendererDataModel,
} from "../validation";
import { isJson } from "../validation/strict";

type RendererRequest = Extract<A2UIAgentToRendererMessage, { callRendererFunction: unknown }>["callRendererFunction"];
type Surface = { model: SurfaceDataModel; signal: AbortSignal; catalogId: string };
type Value = ReturnType<SurfaceDataModel["read"]>;

type Handler<Result> = (args: Readonly<Record<string, Value>>, context: {
  signal: AbortSignal;
  formatString(template: string): Promise<string>;
}) => Result | Promise<Result>;

export interface RendererFunction {
  /** The v1.0 catalog default is rendererOnly. */
  allowedCallers?: "rendererOnly" | "agentOnly" | "rendererOrAgent";
  execute: Handler<Value> | Handler<void>;
}

export type ActionMetadata = {
  a2uiRendererCapabilities: RendererCapabilities;
  a2uiRendererDataModel?: RendererDataModel;
};

export interface FunctionOptions {
  resolveFunction?: (catalogId: string, name: string) => RendererFunction | undefined;
  onMessage?: (message: A2UIRendererToAgentMessage, metadata?: ActionMetadata) => void;
  /** Time limit for outstanding calls in either direction. Defaults to 30 seconds. */
  functionTimeoutMs?: number;
}

class InvalidCall extends Error {}
export class ExpressionError extends Error {
  readonly code = "EXPRESSION_ERROR";
  constructor(readonly functionCallId: string, message: string) {
    super(message);
  }
}

// Resolved data must not turn back into expressions when sent over the wire.
function literal(value: A2UIValue): A2UIValue {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(literal);
  return Object.fromEntries(Object.entries(value).map(([key, v]) =>
    [key.startsWith("@") ? "@" + key : key, literal(v)]));
}

export class FunctionRouter {
  readonly #pending = new Map<string, (reply: FunctionResponse) => void>();
  readonly #timeout: number;
  readonly #lifetime = new AbortController();
  readonly #options: FunctionOptions;

  constructor(options: FunctionOptions) {
    this.#options = options;
    this.#timeout = options.functionTimeoutMs ?? 30_000;
    if (!Number.isSafeInteger(this.#timeout) || this.#timeout < 1 || this.#timeout > 2147483647) {
      throw new RangeError("Invalid function timeout");
    }
  }

  context(surface: Surface, surfaceId?: string, options?: BasicOptions): RoutedContext {
    const { model, signal } = surface;
    const ctx: RoutedContext = {
      ...options, model,
      route: async (call, nested, navigation) => {
        signal.throwIfAborted();
        const name = call["@call"];
        const catalogId = call.catalogId ?? surface.catalogId;
        if (name === "@index" || isBasic({ ...call, catalogId })) {
          // No Basic Catalog function opts into agent invocation.
          if (surfaceId === undefined) throw new InvalidCall();
          return runBasic(call, ctx, nested, navigation);
        }
        const fn = this.#options.resolveFunction?.(catalogId, name);
        const argumentsForCall = () => nested(call.args ?? {}) as Promise<Record<string, A2UIValue>>;
        if (!fn) {
          if (surfaceId === undefined) throw new InvalidCall();
          const args = await argumentsForCall();
          signal.throwIfAborted();
          return this.#send(surfaceId, signal, { "@call": name, catalogId, args });
        }
        if (surfaceId === undefined ? fn.allowedCallers !== "agentOnly" && fn.allowedCallers !== "rendererOrAgent"
          : fn.allowedCallers === "agentOnly") throw new InvalidCall();
        const args = await argumentsForCall();
        signal.throwIfAborted();
        const result = await fn.execute(args, {
          signal,
          // Use the same caller permissions and nesting limit inside interpolations.
          formatString: value => runBasic({ "@call": "formatString", args: { value } }, ctx, nested) as Promise<string>,
        });
        signal.throwIfAborted();
        if (!isJson(result ?? null)) throw new TypeError("Invalid function result");
        return result ?? null;
      },
    };
    return ctx;
  }

  #send(surfaceId: string, signal: AbortSignal, call: Required<FunctionCall>): Promise<A2UIValue> {
    const send = this.#options.onMessage;
    const functionCallId = crypto.randomUUID();
    const message = { version: "1.0", callAgentFunction: {
      surfaceId, functionCallId, callFunction: { ...call, args: literal(call.args) },
    } };
    if (!send || !validateRendererToAgent(message)) throw new InvalidCall("Cannot send agent call");
    return new Promise((resolveCall, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new ExpressionError(functionCallId, "Agent function timed out"));
      }, this.#timeout);
      const abort = () => {
        cleanup();
        reject(signal.reason as Error);
      };
      const cleanup = () => {
        clearTimeout(timer);
        this.#pending.delete(functionCallId);
        signal.removeEventListener("abort", abort);
      };
      signal.addEventListener("abort", abort, { once: true });
      // Register before sending so a synchronous transport can reply immediately.
      this.#pending.set(functionCallId, reply => {
        cleanup();
        if ("error" in reply) reject(new ExpressionError(functionCallId, reply.error.message));
        else resolveCall(reply.value);
      });
      try {
        send(message);
      } catch (error) {
        cleanup();
        reject(new Error("Agent transport failed", { cause: error }));
      }
    });
  }

  receive(reply: FunctionResponse) {
    const complete = this.#pending.get(reply.functionCallId);
    if (!complete) return false;
    complete(reply);
    return true;
  }

  reply(rendererFunctionResponse: FunctionResponse) {
    this.#options.onMessage?.({ version: "1.0", rendererFunctionResponse });
  }

  invalid(functionCallId: string) {
    this.reply({ functionCallId, error: { code: "INVALID_FUNCTION_CALL", message: "Invalid renderer function call" } });
  }

  async render({ surfaceId, functionCallId, callFunction }: RendererRequest, surface?: Surface) {
    if (!surface && surfaceId !== undefined) {
      this.invalid(functionCallId);
      return;
    }
    const model = surface?.model ?? new SurfaceDataModel();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, surface?.signal ?? this.#lifetime.signal]);
    const timer = setTimeout(() => { controller.abort(); }, this.#timeout);
    let response: FunctionResponse;
    try {
      const ctx = this.context({ model, signal, catalogId: surface?.catalogId ?? callFunction.catalogId });
      const value = await Promise.race([
        resolve(callFunction, ctx),
        new Promise<never>((_, reject) => {
          signal.addEventListener("abort", () => { reject(signal.reason as Error); }, { once: true });
        }),
      ]);
      response = { functionCallId, value: (value ?? null) as A2UIValue };
    } catch (error) {
      if (error instanceof InvalidCall) {
        this.invalid(functionCallId);
        return;
      }
      response = { functionCallId, error: { code: "EXPRESSION_ERROR", message: "Renderer function failed" } };
    } finally {
      clearTimeout(timer);
      if (!surface) model.dispose();
    }
    this.reply(response);
  }

  dispose() {
    this.#lifetime.abort();
  }
}
