import { A2UIMessageProcessor, type ProcessorOptions } from "../../a2ui/processor";
import type { A2UIRendererToAgentMessage } from "../../a2ui/validation";
import type { OmniChatStore } from "../../core/store/create-store";
import type { A2UIAgentToRendererMessage, A2UIOutboundMetadata, TransportAdapter, TransportSignal } from "../../core/transport";
import { createSurfaceKeeper } from "./surfaces";

/** Carry A2UI messages between surfaces and the agent, outside a chat turn. */
export function createAgentChannel(
  store: OmniChatStore, registry: ProcessorOptions["registry"], transport: () => TransportAdapter,
  telemetry: NonNullable<ProcessorOptions["telemetry"]>,
) {
  // Agents address surfaces and calls by ID. Transports also need the chat, even after the user opens another one.
  const calls = new Map<string, string>();
  const lifetime = new AbortController();

  /** Remember which chat a message belongs to before processing it. */
  function claim(message: A2UIAgentToRendererMessage, threadId: string) {
    if ("createSurface" in message && typeof message.createSurface.surfaceId === "string") {
      surfaces.claim(message.createSurface.surfaceId, threadId);
      return;
    }
    const id = "callRendererFunction" in message ? message.callRendererFunction.functionCallId
      : "agentFunctionResponse" in message && "error" in message.agentFunctionResponse
        ? message.agentFunctionResponse.functionCallId : undefined;
    if (typeof id === "string") calls.set(id, threadId);
  }

  async function send(message: A2UIRendererToAgentMessage, metadata: A2UIOutboundMetadata, signal: TransportSignal) {
    const adapter = transport();
    if (!adapter.sendProtocolEnvelope) throw new Error("Transport does not support A2UI actions");
    const { surfaceId, functionCallId }: { surfaceId?: string; functionCallId?: string } =
      "action" in message ? message.action : "error" in message ? message.error
      : "callAgentFunction" in message ? message.callAgentFunction : message.rendererFunctionResponse;
    const owner = surfaceId === undefined ? calls.get(functionCallId ?? "") : surfaces.ownerOf(surfaceId);
    const threadId = owner ?? store.getState().activeSessionId ?? "";
    if (functionCallId !== undefined) calls.delete(functionCallId);
    const replies = await adapter.sendProtocolEnvelope(message, { ...metadata, threadId }, signal);
    for (const reply of replies ?? []) claim(reply, threadId);
    return replies;
  }

  async function notify(message: A2UIRendererToAgentMessage) {
    const call = "callAgentFunction" in message ? message.callAgentFunction : undefined;
    try {
      const signal = call && processor.getSurface(call.surfaceId)?.signal;
      const replies = await send(message, { a2uiRendererCapabilities: processor.getRendererCapabilities() }, signal ?? lifetime.signal);
      // Replies to an error could fail again, so processing them might never end.
      if (!("error" in message)) for (const reply of replies ?? []) processor.process(reply);
    } catch {
      // Middleware has observed the failure. Settle the waiting expression now instead of at its timeout.
      if (call) processor.process({ version: "1.0", agentFunctionResponse: { functionCallId: call.functionCallId,
        error: { code: "TRANSPORT_FAILED", message: "Agent function unavailable" } } });
    }
  }

  const processor = new A2UIMessageProcessor({
    ...(registry && { registry }), telemetry, transport: { sendProtocolEnvelope: send },
    onMessage(message) { void notify(message); },
  });

  const surfaces = createSurfaceKeeper(store, processor);

  // The processor reports every surface as deleted when it goes. The keeper must not save that.
  return { processor, surfaces, claim, dispose() { lifetime.abort(); surfaces.dispose(); processor.dispose(); } };
}
