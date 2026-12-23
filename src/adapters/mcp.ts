import {
  validateAgentCapabilities, validateRendererCapabilities, validateRendererDataModel, validateRendererToAgent,
} from "../a2ui/schemas/generated/validators";
import type { JsonValue } from "../core/state/types";
import type {
  A2UIAgentToRendererMessage, A2UIOutboundMetadata, TransportAdapter, TransportSendRequest, TransportSignal,
} from "../core/transport";
import type { HttpOptions } from "./http";
import { extension, hydrate, metadata, record, required, templateMessages, toolContent } from "./mcp-content";
import { createRpc } from "./mcp-rpc";

const basicCatalog = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const reserved = ["a2ui_action", "a2ui_error", "a2ui_call_function", "a2ui_function_response"];

export interface MCPAdapterOptions extends HttpOptions {
  /** The model-visible tool for a turn. Renderer envelopes use separate app-only tools. */
  toolName: string;
  /** Defaults to { prompt: lastUserMessage.content }. */
  argumentsFor?: (request: TransportSendRequest) => Record<string, JsonValue>;
  rendererCapabilities?: A2UIOutboundMetadata;
  includeInlineCatalogs?: boolean;
}

export interface MCPAdapter extends TransportAdapter {
  readonly protocol: "mcp";
  negotiateCapabilities: NonNullable<TransportAdapter["negotiateCapabilities"]>;
  sendProtocolEnvelope: NonNullable<TransportAdapter["sendProtocolEnvelope"]>;
  /** Forget surface ownership and pending renderer calls when a thread closes. */
  clearSession(threadId: string): void;
}

interface Session {
  surfaces: Map<string, boolean>;
  calls: Set<string>;
}

function modelFor(session: Session, value: unknown) {
  if (value === undefined) return;
  if (!validateRendererDataModel(value) || !record(value) || !record(value.surfaces)) {
    throw new Error("Invalid MCP renderer data model");
  }
  const entries = Object.entries(value.surfaces).filter(([id]) => session.surfaces.get(id));
  if (entries.length) return { version: "1.0", surfaces: Object.fromEntries(entries) };
}

function renderer(input: A2UIOutboundMetadata, inline: boolean) {
  if (!validateRendererCapabilities(input)) throw new Error("Invalid MCP renderer capabilities");
  const config = { ...input["1.0"] as Record<string, JsonValue> };
  if (!inline) delete config.inlineCatalogs;
  return { "1.0": config };
}

/** One server per adapter. Each thread owns its surfaces and pending renderer function IDs. */
export function createMCPAdapter(options: MCPAdapterOptions): MCPAdapter {
  const toolName = required(options.toolName);
  if (reserved.includes(toolName)) throw new Error("Reserved MCP tool");
  const rpc = createRpc({ ...options, url: required(options.url) });
  const sessions = new Map<string, Session>();
  const inline = options.includeInlineCatalogs === true;
  const defaults = options.rendererCapabilities ?? { "1.0": { supportedCatalogIds: [basicCatalog] } };
  let capabilities = renderer(defaults, inline);
  let negotiation = 0;

  async function descriptor(name: string, app: boolean, caps: A2UIOutboundMetadata, signal?: TransportSignal) {
    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await rpc("tools/list", cursor ? { cursor } : {}, caps, signal);
      if (!Array.isArray(page.tools)) throw new Error("Invalid MCP tool list");
      const tool: unknown = page.tools.find((item: unknown) => record(item) && item.name === name);
      if (record(tool)) {
        const info = metadata(tool);
        const visibility = info.visibility ?? ["model", "app"];
        if (!Array.isArray(visibility) ||
            (app ? visibility.length !== 1 || visibility[0] !== "app" : !visibility.includes("model"))) {
          throw new Error("MCP tool visibility mismatch");
        }
        return info;
      }
      if (page.nextCursor === undefined) break;
      cursor = required(page.nextCursor);
      if (seen.has(cursor)) throw new Error("Repeated MCP tools cursor");
      seen.add(cursor);
    } while (seen.size < 100);
    throw new Error("MCP tool unavailable");
  }

  async function invoke(
    threadId: string, name: string, args: Record<string, JsonValue>, app: boolean,
    metadata: A2UIOutboundMetadata | undefined, signal?: TransportSignal,
  ) {
    const session = sessions.get(threadId) ?? { surfaces: new Map<string, boolean>(), calls: new Set<string>() };
    sessions.set(threadId, session);
    const caps = capabilities;
    function checkOpen() {
      if (signal?.aborted) throw new Error("MCP request aborted");
      if (sessions.get(threadId) !== session) throw new Error("MCP session closed");
    }
    const model = metadata?.sendDataModel === false ? undefined : modelFor(session, metadata?.a2uiRendererDataModel);
    const info = await descriptor(name, app, caps, signal);
    checkOpen();
    const result = await rpc("tools/call", { name, arguments: args }, caps, signal, model);
    const { meta, text, updates } = toolContent(result);
    const layout = [];
    for (const uri of new Set(meta.uris ?? info.uris)) {
      checkOpen();
      const resource = await rpc("resources/read", { uri }, caps, signal);
      layout.push(...templateMessages(resource, uri));
    }
    checkOpen();
    const messages = hydrate(layout, updates, meta.target ?? info.target, result.structuredContent, session.surfaces);
    if (name === "a2ui_call_function" && !messages.some(message =>
      "agentFunctionResponse" in message && message.agentFunctionResponse.functionCallId === args.functionCallId)) {
      throw new Error("Missing matching MCP function response");
    }
    function accept(message: A2UIAgentToRendererMessage) {
      checkOpen();
      if ("createSurface" in message) {
        const surface = message.createSurface;
        session.surfaces.set(required(surface.surfaceId), surface.sendDataModel === true);
      } else if ("deleteSurface" in message) {
        session.surfaces.delete(required(message.deleteSurface.surfaceId));
      } else if ("callRendererFunction" in message) {
        session.calls.add(required(message.callRendererFunction.functionCallId));
      }
    }
    return { text, messages, checkOpen, accept };
  }

  return {
    protocol: "mcp",
    clearSession(threadId) { sessions.delete(threadId); },
    async negotiateCapabilities(input) {
      const offered = renderer(input, inline);
      const current = ++negotiation;
      const result = await rpc("server/discover", {}, offered);
      const extensions = record(result.capabilities) ? result.capabilities.extensions : undefined;
      const settings = record(extensions) ? extensions[extension] : undefined;
      const agent = record(settings) ? settings.agentCapabilities : undefined;
      if (agent !== undefined && !validateAgentCapabilities(agent)) throw new Error("Invalid MCP agent capabilities");
      const summary = agent as A2UIOutboundMetadata | undefined;
      const version = summary?.["1.0"];
      if (current === negotiation) {
        capabilities = renderer(input, inline || (record(version) && version.acceptsInlineCatalogs === true));
      }
      return summary ?? null;
    },
    async *send(request) {
      const threadId = required(request.threadId);
      const partId = required(request.runId);
      const args = options.argumentsFor?.(request) ?? {
        prompt: required(request.messages.slice().reverse().find(message => message.role === "user")?.content),
      };
      const { signal } = request;
      const result = await invoke(threadId, toolName, args, false, request.metadata, signal);
      yield { type: "run-started" };
      for (const delta of result.text) {
        result.checkOpen();
        yield { type: "text-delta", partId, delta };
      }
      for (const payload of result.messages) {
        result.accept(payload);
        yield { type: "a2ui", payload };
      }
      result.checkOpen();
      yield { type: "run-finished" };
    },
    async sendProtocolEnvelope(envelope, meta, signal) {
      if (!validateRendererToAgent(envelope)) throw new Error("Invalid renderer A2UI message");
      const threadId = required(meta.threadId);
      const session = sessions.get(threadId);
      const [name, args] = "action" in envelope ? ["a2ui_action", envelope.action] as const
        : "error" in envelope ? ["a2ui_error", envelope.error] as const
        : "callAgentFunction" in envelope ? ["a2ui_call_function", envelope.callAgentFunction] as const
        : ["a2ui_function_response", envelope.rendererFunctionResponse] as const;
      if (!session || (args.surfaceId !== undefined && !session.surfaces.has(required(args.surfaceId)))) {
        throw new Error("Unknown MCP surface owner");
      }
      if (name === "a2ui_function_response" && !session.calls.has(required(args.functionCallId))) {
        throw new Error("Unknown MCP renderer function");
      }
      const result = await invoke(threadId, name, args, true, meta, signal);
      result.checkOpen();
      if (name === "a2ui_function_response") session.calls.delete(required(args.functionCallId));
      result.messages.forEach(result.accept);
      return result.messages;
    },
  };
}
