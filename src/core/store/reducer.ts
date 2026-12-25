import { appendMessage, editMessage, regenerateFrom, switchBranch, type BranchDraft } from "../branching/branches";
import { lookup, requireInactiveStream } from "../state/guards";
import { createModelRegistry } from "../models/registry";
import { requireHydrated, touchSession } from "./session-cache";
import { loadThread, removeSession } from "./session-snapshot";
import type { SessionSnapshot } from "../sessions/types";
import { reduceToolState, type ToolAction } from "../tools/store";
import type {
  CanonicalMessage, MessagePart, ModelCapabilities, ModelDefinition, ModelParameters, OmniChatError, OmniChatState, SessionRecord,
  SurfaceState,
} from "../state/types";

export type OmniChatAction =
  | ToolAction
  | { type: "session/upsert"; session: SessionRecord }
  | { type: "session/load"; snapshot: SessionSnapshot }
  | { type: "session/remove"; sessionId: string }
  | { type: "session/select"; sessionId: string | null }
  | { type: "message/append"; message: CanonicalMessage }
  | { type: "message/edit" | "message/regenerate"; messageId: string; draft: BranchDraft }
  | { type: "branch/switch"; messageId: string }
  | { type: "part/upsert"; messageId: string; part: MessagePart }
  | { type: "stream/start"; messageId: string; abortControllerId: string }
  | { type: "stream/status"; abortControllerId: string; status: "streaming" | "reconnecting" }
  | { type: "stream/text"; abortControllerId: string; partId: string; delta: string }
  | { type: "stream/finish"; abortControllerId: string; error?: OmniChatError }
  | { type: "model/select"; modelId: string | null }
  | { type: "model/switch"; modelId: string; timestamp: number; effective: ModelCapabilities; discovered?: ModelDefinition }
  | { type: "model/parameters"; parameters: ModelParameters }
  | { type: "model/negotiating"; negotiating: boolean };

function activate(state: OmniChatState, session: SessionRecord | null, surfaces: readonly SurfaceState[] = []): OmniChatState {
  return {
    ...state,
    activeSessionId: session?.id ?? null,
    // Saved surfaces of the open chat, for the provider to draw. They must never outlive a switch to another chat.
    a2ui: { ...state.a2ui, surfacesById: Object.fromEntries(surfaces.map(surface => [surface.surfaceId, surface])) },
    models: {
      registry: state.models.registry,
      activeModelId: session?.modelId ?? null,
      parameters: session?.modelParameters ?? {},
      negotiating: false,
      ...(state.activeSessionId === null && session?.modelId === state.models.activeModelId &&
        state.models.effective && { effective: state.models.effective }),
    },
    stream: { status: "idle", activeMessageId: null, abortControllerId: null, lastError: null },
  };
}

export function activateHydrated(state: OmniChatState, sessionId: string, surfaces?: readonly SurfaceState[]): OmniChatState {
  requireInactiveStream(state);
  return touchSession(activate(state, lookup(state.sessionsById, sessionId, "session"), surfaces), sessionId);
}

function upsertSession(state: OmniChatState, input: SessionRecord): OmniChatState {
  if (!input.id.trim()) throw new Error("Expected a non-empty session ID");
  const session = { ...input, tags: [...input.tags], modelParameters: { ...input.modelParameters } };
  const exists = Object.hasOwn(state.sessionsById, session.id);
  const next = {
    ...state,
    sessionsById: { ...state.sessionsById, [session.id]: session },
    sessionOrder: exists ? state.sessionOrder : [...state.sessionOrder, session.id],
    threadIndex: exists ? state.threadIndex : { ...state.threadIndex, [session.id]: [] },
  };
  if (!state.sessionOrder.length) return activate(next, session);
  if (state.activeSessionId !== session.id) return next;
  // A generated title may arrive mid-stream without changing the active model.
  const { activeModelId, parameters } = state.models;
  const keys = Object.keys({ ...parameters, ...session.modelParameters }) as (keyof ModelParameters)[];
  if (activeModelId === session.modelId && keys.every(key => parameters[key] === session.modelParameters[key])) {
    return next;
  }
  requireInactiveStream(state);
  return { ...next, models: {
    registry: state.models.registry, activeModelId: session.modelId, parameters: session.modelParameters, negotiating: false,
  } };
}

function withParts(state: OmniChatState, message: CanonicalMessage, parts: MessagePart[]): OmniChatState {
  return {
    ...state,
    messagesById: { ...state.messagesById, [message.id]: { ...message, parts } },
  };
}

/** Buffered replies insert new parts at their original positions among live tools. */
export function upsertMessagePart(state: OmniChatState, messageId: string, part: MessagePart, position?: number) {
  const message = lookup(state.messagesById, messageId, "message");
  requireHydrated(state, message.sessionId);
  if (!part.id.trim()) throw new Error("Expected a non-empty part ID");
  const parts = message.parts.slice();
  const index = parts.findIndex(item => item.id === part.id);
  if (index >= 0 && parts[index]?.type !== part.type) throw new Error("Part type cannot change");
  if (index < 0) parts.splice(position ?? parts.length, 0, { ...part });
  else parts[index] = { ...part };
  return withParts(state, message, parts);
}

function updateModel(state: OmniChatState, modelId: string | null, parameters: ModelParameters): OmniChatState {
  requireInactiveStream(state);
  if (state.activeSessionId === null) throw new Error("Model changes require an active session");
  const session = lookup(state.sessionsById, state.activeSessionId, "session");
  return {
    ...state,
    sessionsById: {
      ...state.sessionsById,
      [session.id]: { ...session, modelId, modelParameters: parameters },
    },
    models: { ...state.models, activeModelId: modelId, parameters },
  };
}

/** A controller ID identifies a single run. Late events cannot change a newer run. */
export function reduceOmniChatState(state: OmniChatState, action: OmniChatAction): OmniChatState {
  const { stream, models } = state;
  if ("abortControllerId" in action && action.type !== "stream/start" &&
      action.abortControllerId !== stream.abortControllerId) return state;

  switch (action.type) {
    case "tool/start":
    case "tool/transition":
      return reduceToolState(state, action);
    case "session/upsert":
      return upsertSession(state, action.session);
    case "session/load": {
      requireInactiveStream(state);
      const { snapshot } = action;
      const id = snapshot.session.id;
      const next = upsertSession(removeSession(state, id), snapshot.session);
      return activateHydrated(loadThread(next, snapshot), id, snapshot.surfaces);
    }
    case "session/remove": {
      if (state.activeSessionId !== action.sessionId) return removeSession(state, action.sessionId);
      requireInactiveStream(state);
      return activate(removeSession(state, action.sessionId), null);
    }
    case "session/select":
      if (action.sessionId === state.activeSessionId) return state;
      if (action.sessionId !== null) {
        requireHydrated(state, action.sessionId);
        return activateHydrated(state, action.sessionId);
      }
      requireInactiveStream(state);
      return activate(state, null);
    case "message/append":
      requireHydrated(state, action.message.sessionId);
      return touchSession(appendMessage(state, action.message), action.message.sessionId);
    case "message/edit":
      return editMessage(state, action.messageId, action.draft);
    case "message/regenerate":
      return regenerateFrom(state, action.messageId, action.draft);
    case "branch/switch":
      return switchBranch(state, action.messageId);
    case "part/upsert":
      return upsertMessagePart(state, action.messageId, action.part);
    case "stream/start": {
      if (models.negotiating) throw new Error("Model negotiation pending");
      requireInactiveStream(state);
      const message = lookup(state.messagesById, action.messageId, "message");
      if (message.sessionId !== state.activeSessionId || message.role !== "assistant") {
        throw new Error("Streams require an assistant message in the active session");
      }
      if (!action.abortControllerId.trim()) throw new Error("Expected a non-empty controller ID");
      return {
        ...state,
        stream: {
          status: "connecting", activeMessageId: message.id,
          abortControllerId: action.abortControllerId, lastError: null,
        },
      };
    }
    case "stream/status":
      return { ...state, stream: { ...stream, status: action.status } };
    case "stream/text": {
      const message = lookup(state.messagesById, stream.activeMessageId, "message");
      const index = message.parts.findIndex(part => part.id === action.partId);
      const part = message.parts[index];
      if (part?.type !== "text" || !part.isStreaming) throw new Error("Expected a streaming text part");
      const parts = message.parts.slice();
      parts[index] = { ...part, text: part.text + action.delta };
      const next = withParts(state, message, parts);
      return stream.status === "streaming" ? next : { ...next, stream: { ...stream, status: "streaming" } };
    }
    case "stream/finish": {
      const message = lookup(state.messagesById, stream.activeMessageId, "message");
      const parts = message.parts.map(part =>
        part.type === "text" && part.isStreaming ? { ...part, isStreaming: false } : part);
      return {
        ...withParts(state, message, parts),
        stream: {
          status: action.error ? "error" : "idle", activeMessageId: null, abortControllerId: null,
          lastError: action.error ? { ...action.error } : null,
        },
      };
    }
    case "model/switch": {
      const registry = action.discovered && !Object.hasOwn(models.registry, action.modelId)
        ? { ...models.registry, ...createModelRegistry([action.discovered]) } : models.registry;
      const model = lookup(registry, action.modelId, "model");
      const parameters = { ...model.defaultParameters };
      if (state.activeSessionId === null && action.discovered) {
        return { ...state, models: { registry, activeModelId: model.id, parameters, negotiating: false, effective: action.effective } };
      }
      const next = updateModel(state, model.id, parameters);
      const sessionId = lookup(next.sessionsById, next.activeSessionId, "session").id;
      return {
        ...next,
        models: { ...next.models, registry, negotiating: false, effective: action.effective },
        modelSwitches: [...state.modelSwitches, {
          type: "model-switch", timestamp: action.timestamp, sessionId, from: models.activeModelId, to: model.id,
          afterMessageId: state.threadIndex[sessionId]?.at(-1) ?? null,
        }],
      };
    }
    case "model/select": {
      if (models.negotiating) throw new Error("Model negotiation pending");
      const model = action.modelId === null ? null : lookup(models.registry, action.modelId, "model");
      const next = updateModel(state, action.modelId, { ...model?.defaultParameters });
      delete next.models.effective;
      return next;
    }
    case "model/parameters":
      if (models.negotiating) throw new Error("Model negotiation pending");
      // Endpoint-backed pickers can select a model before the first turn creates a session.
      if (state.activeSessionId === null && models.activeModelId !== null) {
        requireInactiveStream(state);
        return { ...state, models: { ...models, parameters: { ...models.parameters, ...action.parameters } } };
      }
      return updateModel(state, models.activeModelId, { ...models.parameters, ...action.parameters });
    case "model/negotiating":
      return { ...state, models: { ...models, negotiating: action.negotiating } };
    default:
      throw new Error("Unknown chat action");
  }
}
