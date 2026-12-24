import { readDataModel } from "../a2ui/data-model/pointer";
import { validateAgentToRenderer } from "../a2ui/validation";
import { childPath } from "../a2ui/validation/rules";
import type { JsonValue, ToolCallRecord } from "../core/state/types";
import type { OmniChatStore } from "../core/store/create-store";
import { createTelemetry, type AuditEvent, type TelemetrySink } from "../core/telemetry/sink";
import type { ToolCallEvent } from "../core/tools/tool-call";
import type { NormalizedStreamEvent } from "../core/stream/frames";
import type { TransportAdapter, TransportSendRequest } from "../core/transport";
import { object, standard, validateArgs, type ParametersSchema, type ToolArgs } from "./tool-schema";

export interface ToolActionDefinition<Args = ToolArgs> {
  name: string;
  description?: string;
  parameters: ParametersSchema;
  /** Wire descriptor for Standard Schema validators without a JSON Schema representation. */
  inputSchema?: ToolArgs;
  requiresApproval?: boolean;
  execute(args: Args, context: { signal: AbortSignal; sessionId: string }): JsonValue | Promise<JsonValue>;
}

type Decision = { type: "approve" } | { type: "reject"; reason: string } | { type: "edit-args"; args: unknown };
type Registration = { current: ToolActionDefinition; signal: AbortSignal };
type Pending = (decision: Decision) => Promise<void>;

function decode(value: JsonValue | undefined) {
  return typeof value === "string" ? JSON.parse(value) as JsonValue : value;
}

function* toolSurfaces(call: ToolCallRecord, config: TransportSendRequest["a2ui"]): Generator<NormalizedStreamEvent> {
  if (!config?.toolName || call.toolName !== config.toolName || call.status !== "output-available") return;
  const { identifier } = config;
  let value: JsonValue | undefined;
  try {
    value = decode(call.output);
    if (identifier && identifier !== "/") {
      if (value === undefined) return;
      // Wrapping the result also supports pointers into top-level arrays.
      const path = identifier.startsWith("/") ? identifier : childPath("", identifier);
      value = decode(readDataModel({ result: value }, "/result" + path));
    }
  } catch (error) {
    // A tool may return plain text or a different shape. Keep the original result usable.
    if (error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError) return;
    throw error;
  }
  const messages: unknown[] = Array.isArray(value) ? value : [value];
  if (!messages.every(validateAgentToRenderer)) return;
  for (const payload of messages) yield { type: "a2ui", payload };
}

export function createToolRuntime(store: OmniChatStore) {
  const registrations = new Map<string, Registration>();
  const pending = new Map<string, Pending>();
  const read = (id: string) => store.getState().toolCallsById[id];
  const transition = (toolCallId: string, event: ToolCallEvent) => {
    store.dispatch({ type: "tool/transition", toolCallId, event });
  };

  function register(name: string, latest: { current: ToolActionDefinition }) {
    if (!name.trim() || registrations.has(name)) throw new Error("Expected a unique, nonempty tool name");
    const lifetime = new AbortController();
    registrations.set(name, { get current() { return latest.current; }, signal: lifetime.signal });
    return () => { registrations.delete(name); lifetime.abort(); };
  }

  async function decide(id: string, decision: Decision) {
    const apply = pending.get(id);
    if (!apply) throw new Error("No pending approval");
    await apply(decision);
  }

  async function invoke(call: ToolCallRecord, registration: Registration, stream: AbortSignal, sink?: TelemetrySink) {
    const signal = AbortSignal.any([stream, registration.signal]);
    const { id, toolName } = call;
    const definition = registration.current;
    const sessionId = store.getState().messagesById[call.messageId]?.sessionId ?? "";
    if (!sessionId || call.status !== "input-available") throw new Error("Invalid tool input");
    const telemetry = createTelemetry(sink);
    const check = () => {
      signal.throwIfAborted();
      if (registrations.get(toolName) !== registration || store.getState().activeSessionId !== sessionId) {
        throw new Error("Tool registration expired");
      }
    };
    async function audit(eventType: AuditEvent["eventType"], payload: JsonValue) {
      if (!sink?.recordAudit) return;
      const bytes = new TextEncoder().encode(JSON.stringify([id, toolName, eventType, payload]));
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      const payloadHash = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
      check();
      telemetry.recordAudit({ eventType, timestamp: Date.now(), sessionId,
        actor: eventType === "tool-execution" ? "client" : "user", payloadHash });
    }
    let release: (() => void) | undefined;
    const cancel = () => {
      pending.delete(id);
      const status = read(id)?.status;
      if (status === "input-available") transition(id, { type: "abort-input", atMs: Date.now() });
      if (status === "awaiting-approval" || status === "executing") transition(id, { type: "cancel", atMs: Date.now() });
      release?.();
    };
    // Abort state can change across each await, including during async schema validation.
    const cancelled = () => signal.aborted;
    if (cancelled()) { cancel(); return; }
    signal.addEventListener("abort", cancel, { once: true });
    try {
      let args: ToolArgs;
      try {
        args = await validateArgs(definition.parameters, call.args);
      } catch {
        if (!cancelled()) transition(id, { type: "invalid-input", atMs: Date.now() });
        return;
      }
      if (cancelled()) return;
      check();
      if (call.requiresApproval) {
        await new Promise<void>(resolve => {
          release = resolve;
          let busy = false;
          pending.set(id, async decision => {
            if (busy) throw new Error("Approval already in progress");
            busy = true;
            try {
              check();
              if (decision.type === "reject") {
                await audit("reject", decision.reason);
                check();
                transition(id, { type: "deny", reason: decision.reason });
              } else {
                const approved = decision.type === "edit-args"
                  ? await validateArgs(definition.parameters, decision.args) : args;
                if (decision.type === "edit-args") await audit("edit-args", approved);
                await audit("approve", approved);
                check();
                args = approved;
                transition(id, { type: "approve", args, atMs: Date.now() });
              }
              pending.delete(id);
              resolve();
            } finally {
              busy = false;
            }
          });
          transition(id, { type: "request-approval", args, atMs: Date.now() });
        });
        if (read(id)?.status !== "executing") return;
      } else transition(id, { type: "execute", args, atMs: Date.now() });
      const span = telemetry.startSpan("tool.execution");
      try {
        await audit("tool-execution", args);
        check();
        const output = await definition.execute(structuredClone(args), { sessionId, signal });
        check();
        transition(id, { type: "success", output, atMs: Date.now() });
      } catch {
        if (!cancelled()) transition(id, { type: "failure", atMs: Date.now(),
          error: { code: "TOOL_FAILED", message: "Tool execution failed.", recoverable: true } });
      } finally {
        span.end();
      }
    } finally {
      signal.removeEventListener("abort", cancel);
      pending.delete(id);
    }
  }

  async function* send(adapter: TransportAdapter, messageId: string, request: TransportSendRequest,
    signal: AbortSignal, sink?: TelemetrySink): AsyncGenerator<NormalizedStreamEvent> {
    const tools = [...(request.tools ?? [])];
    const available = new Map(registrations);
    for (const { current: def } of available.values()) {
      if (!tools.some(tool => tool.name === def.name)) tools.push({
        name: def.name, description: def.description ?? def.name,
        parameters: def.inputSchema ?? (standard(def.parameters) ? { type: "object" } : def.parameters as ToolArgs),
      });
    }
    const messages = [...request.messages];
    let runId = request.runId;
    for (let round = 0; round < 16; round++) {
      // Server tools also need message parts, but only registered client actions may execute locally.
      const started = new Map<string, Registration | undefined>();
      const jobs = new Map<string, Promise<Error | undefined>>();
      const turn = available.size ? { ...request, runId, messages: [...messages], tools, signal } : { ...request, signal };
      for await (const event of adapter.send(turn)) {
        if (event.type === "run-finished") break;
        yield event;
        // The stream router validates the frame before resuming this generator.
        if (event.type !== "tool-call" || !object(event.payload)) continue;
        const { toolName, toolCallId: id, type, delta, input } = event.payload;
        if (typeof id !== "string" || jobs.has(id)) continue;
        if (!started.has(id) && (type === "start" || type === "input-available") && typeof toolName === "string") {
          const entry = available.get(toolName);
          store.dispatch({ type: "tool/start", messageId, toolCallId: id, toolName,
            requiresApproval: entry?.current.requiresApproval ?? false });
          started.set(id, entry);
        }
        const registration = started.get(id);
        if (!started.has(id)) continue;
        if (toolName !== undefined && toolName !== read(id)?.toolName) throw new Error("Tool name changed");
        if (type === "input-delta" && typeof delta === "string") transition(id, { type, delta });
        if (type === "input-end" || type === "input-available") {
          transition(id, { type: "input-end", ...(type === "input-available" && input !== undefined && { input }) });
          const call = read(id);
          if (call?.status !== "input-available") throw new Error("Malformed tool arguments");
          if (!registration) {
            transition(id, { type: "execute", atMs: Date.now() });
            continue;
          }
          // Attach a rejection handler immediately while the adapter continues streaming other calls.
          jobs.set(id, invoke(call, registration, signal, sink).then(() => undefined,
            (cause: unknown) => new Error("Tool handling failed", { cause })));
        } else if (!registration && type === "output-available" && event.payload.output !== undefined) {
          transition(id, { type: "success", atMs: Date.now(), output: event.payload.output });
          const call = read(id);
          if (call) yield* toolSurfaces(call, request.a2ui);
        } else if (!registration && type === "output-error") {
          transition(id, { type: "failure", atMs: Date.now(),
            error: { code: "TOOL_FAILED", message: "Tool call failed.", recoverable: true } });
        }
      }
      if (!jobs.size) {
        yield { type: "run-finished" };
        return;
      }
      const failure = (await Promise.all(jobs.values())).find(result => result instanceof Error);
      if (failure) throw failure;
      signal.throwIfAborted();
      const replies: TransportSendRequest["messages"][number][] = [];
      const toolCalls = [];
      for (const id of jobs.keys()) {
        const call = read(id);
        if (!call) throw new Error("Missing tool result");
        yield* toolSurfaces(call, request.a2ui);
        const value = call.status === "output-available" ? call.output : { status: call.status };
        replies.push({ id: id + "-result", role: "tool", toolCallId: id, content: JSON.stringify(value) });
        toolCalls.push({ id, type: "function", function: { name: call.toolName, arguments: JSON.stringify(call.args) } });
      }
      messages.push({ id: runId + "-calls", role: "assistant", toolCalls }, ...replies);
      runId = request.runId + "-" + String(round + 1);
    }
    throw new Error("Too many client tool rounds");
  }

  return { register, decide, send };
}
