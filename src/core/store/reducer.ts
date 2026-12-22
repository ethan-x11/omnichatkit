import type {
  CanonicalMessage, MessagePart, ModelParameters, OmniChatError, OmniChatState, SessionRecord,
} from "../state/types";

export type OmniChatAction =
  | { type: "session/upsert"; session: SessionRecord }
  | { type: "session/select"; sessionId: string | null }
  | { type: "message/append"; message: CanonicalMessage }
  | { type: "part/upsert"; messageId: string; part: MessagePart }
  | { type: "stream/start"; messageId: string; abortControllerId: string }
  | { type: "stream/status"; abortControllerId: string; status: "streaming" | "reconnecting" }
  | { type: "stream/text"; abortControllerId: string; partId: string; delta: string }
  | { type: "stream/finish"; abortControllerId: string; error?: OmniChatError }
  | { type: "model/select"; modelId: string | null }
  | { type: "model/parameters"; parameters: ModelParameters }
  | { type: "model/negotiating"; negotiating: boolean };

function lookup<T>(records: Record<string, T>, id: string | null, kind: string): T {
  const record = id !== null && Object.hasOwn(records, id) ? records[id] : undefined;
  if (record === undefined) throw new Error(`Unknown ${kind} ID`);
  return record;
}

function requireInactiveStream(state: OmniChatState) {
  if (state.stream.activeMessageId !== null) throw new Error("Finish the active stream first");
}

function activate(state: OmniChatState, session: SessionRecord | null): OmniChatState {
  return {
    ...state,
    activeSessionId: session?.id ?? null,
    models: {
      registry: state.models.registry,
      activeModelId: session?.modelId ?? null,
      parameters: session?.modelParameters ?? {},
      negotiating: false,
    },
    stream: { status: "idle", activeMessageId: null, abortControllerId: null, lastError: null },
  };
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
  return { ...next, models: { ...state.models, activeModelId: session.modelId, parameters: session.modelParameters } };
}

function appendMessage(state: OmniChatState, message: CanonicalMessage): OmniChatState {
  const { id, sessionId, parentId, parts } = message;
  const thread = lookup(state.threadIndex, sessionId, "session");
  if (!id.trim() || Object.hasOwn(state.messagesById, id)) throw new Error("Invalid or duplicate message ID");
  if (parentId !== (thread.at(-1) ?? null)) throw new Error("Parent must be the current thread tip");
  const ids = new Set<string>();
  for (const part of parts) {
    if (!part.id.trim() || ids.has(part.id)) throw new Error("Invalid or duplicate part ID");
    ids.add(part.id);
  }
  return {
    ...state,
    messagesById: {
      ...state.messagesById,
      [id]: { ...message, parts: parts.map(part => ({ ...part })) },
    },
    threadIndex: { ...state.threadIndex, [sessionId]: [...thread, id] },
    branchGraph: {
      ...state.branchGraph,
      ...(parentId !== null && { [parentId]: [...lookup(state.branchGraph, parentId, "parent"), id] }),
      [id]: [],
    },
  };
}

function withParts(state: OmniChatState, message: CanonicalMessage, parts: MessagePart[]): OmniChatState {
  return {
    ...state,
    messagesById: { ...state.messagesById, [message.id]: { ...message, parts } },
  };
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
    case "session/upsert":
      return upsertSession(state, action.session);
    case "session/select":
      if (action.sessionId === state.activeSessionId) return state;
      requireInactiveStream(state);
      return activate(state, action.sessionId === null ? null : lookup(state.sessionsById, action.sessionId, "session"));
    case "message/append":
      return appendMessage(state, action.message);
    case "part/upsert": {
      const message = lookup(state.messagesById, action.messageId, "message");
      if (!action.part.id.trim()) throw new Error("Expected a non-empty part ID");
      const parts = message.parts.slice();
      const index = parts.findIndex(part => part.id === action.part.id);
      if (index >= 0 && parts[index]?.type !== action.part.type) throw new Error("Part type cannot change");
      parts[index < 0 ? parts.length : index] = { ...action.part };
      return withParts(state, message, parts);
    }
    case "stream/start": {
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
    case "model/select": {
      const model = action.modelId === null ? null : lookup(models.registry, action.modelId, "model");
      return updateModel(state, action.modelId, { ...model?.defaultParameters });
    }
    case "model/parameters":
      return updateModel(state, models.activeModelId, { ...models.parameters, ...action.parameters });
    case "model/negotiating":
      return { ...state, models: { ...models, negotiating: action.negotiating } };
    default:
      throw new Error("Unknown chat action");
  }
}
