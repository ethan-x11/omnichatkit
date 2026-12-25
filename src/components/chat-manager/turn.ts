import { getActiveThread } from "../../core/branching/branches";
import { defaultSessionTitle } from "../../core/sessions/controller";
import type { CanonicalMessage, JsonValue, MessagePart, OmniChatState } from "../../core/state/types";
import type { TransportAdapter, TransportSendRequest } from "../../core/transport";
import type { OmniChatRuntime } from "../../hooks/use-omni-chat";
import type { ChatOptions } from "./options";

export type Attachment = Extract<MessagePart, { type: "attachment" }>;
export function textOf(message: CanonicalMessage) {
  let text = "";
  let separated = false;
  for (const part of message.parts) {
    if (part.type === "tool-call" || part.type === "a2ui-surface") separated = true;
    if (part.type !== "text" || !part.text) continue;
    if (separated && text && !text.endsWith("\n") && !part.text.startsWith("\n")) text += "\n";
    text += part.text;
    separated = false;
  }
  return text;
}

export function inputModalities(models: OmniChatState["models"], protocol: TransportAdapter["protocol"]) {
  const model = models.activeModelId === null ? undefined : models.registry[models.activeModelId];
  const modalities = model?.modalities ?? ["text"];
  // The built-in A2A and MCP adapters consume a string prompt.
  return protocol === "a2a" || protocol === "mcp" ? modalities.filter(m => m === "text") : modalities;
}

export function accepts(modalities: readonly string[], type: string) {
  return modalities.includes("file") || ["image", "audio", "video"].some(kind =>
    modalities.includes(kind) && type.startsWith(kind + "/"));
}

// Only the active branch goes on the wire. Reasoning, errors and UI parts are local.
function history(state: OmniChatState, protocol: TransportAdapter["protocol"]): TransportSendRequest["messages"] {
  const modalities = inputModalities(state.models, protocol);
  const classic = protocol === "classic";
  return getActiveThread(state).slice(0, -1).map(message => {
    const { id, role } = message;
    const content = textOf(message);
    const parts: JsonValue[] = [];
    for (const part of message.parts) {
      if (part.type !== "attachment" || !part.url || !accepts(modalities, part.mimeType)) continue;
      if (classic) parts.push({ type: "file", mediaType: part.mimeType, filename: part.name, url: part.url });
      else {
        const binary = { type: "binary", mimeType: part.mimeType, filename: part.name };
        parts.push(part.url.startsWith("data:") ? { ...binary, data: part.url.split(",")[1] ?? "" }
          : { ...binary, url: part.url });
      }
    }
    if (!parts.length) return { id, role, content };
    if (content) parts.unshift({ type: "text", text: content });
    return classic ? { id, role, content, parts } : { id, role, content: parts };
  });
}

type Turn = { text: string; files: Attachment[]; edit?: string } | { regenerate: string };

export function startTurn(runtime: OmniChatRuntime, turn: Turn, options: ChatOptions) {
  const { store } = runtime;
  const initial = store.getState();
  if (initial.stream.activeMessageId || initial.models.negotiating) throw new Error("Chat is busy");
  const createdAtMs = Date.now();
  let sessionId = initial.activeSessionId;
  const modelId = initial.models.activeModelId;
  const { reasoningEffort, ...parameters } = initial.models.parameters;
  const forwarded = reasoningEffort && options.mapReasoning
    ? { ...parameters, ...options.mapReasoning(reasoningEffort, modelId) }
    : initial.models.parameters;
  if ("text" in turn) {
    if (!sessionId) {
      sessionId = "draft_" + crypto.randomUUID();
      store.dispatch({ type: "session/upsert", session: { id: sessionId, title: defaultSessionTitle(turn.text),
        createdAtMs, updatedAtMs: createdAtMs, tags: [], pinned: false, archived: false, modelId,
        modelParameters: initial.models.parameters } });
      if (!store.getState().activeSessionId) store.dispatch({ type: "session/select", sessionId });
    }
    const parts: MessagePart[] = [...turn.files];
    if (turn.text) parts.unshift({ type: "text", id: "text", text: turn.text, isStreaming: false });
    const draft = { id: crypto.randomUUID(), createdAtMs, parts };
    if (turn.edit) store.dispatch({ type: "message/edit", messageId: turn.edit, draft });
    else store.dispatch({ type: "message/append", message: { ...draft, sessionId, role: "user",
      parentId: initial.threadIndex[sessionId]?.at(-1) ?? null } });
  }
  if (!sessionId) throw new Error("No active session");
  const reply = { id: crypto.randomUUID(), createdAtMs, parts: [], ...(modelId && { modelId }) };
  if ("regenerate" in turn) store.dispatch({ type: "message/regenerate", messageId: turn.regenerate, draft: reply });
  else store.dispatch({ type: "message/append", message: { ...reply, sessionId, role: "assistant",
    parentId: store.getState().threadIndex[sessionId]?.at(-1) ?? null } });
  const state = store.getState();
  const handle = runtime.startStream(reply.id, { threadId: sessionId, runId: crypto.randomUUID(),
    streaming: options.streaming,
    ...(options.a2ui && { a2ui: options.a2ui }),
    messages: history(state, runtime.transport.protocol),
    forwardedProps: { ...forwarded, ...(modelId && { modelId }) } }, event => {
    // The provider validates and applies the envelope before delivering the event.
    if (event.type !== "a2ui" || !event.payload || typeof event.payload !== "object" || !("createSurface" in event.payload)) return;
    const surface = event.payload.createSurface;
    if (!surface || typeof surface !== "object" || !("surfaceId" in surface) || typeof surface.surfaceId !== "string") return;
    const { surfaceId } = surface;
    store.dispatch({ type: "part/upsert", messageId: reply.id, part: {
      type: "a2ui-surface", id: "surface:" + surfaceId, surfaceId,
      placement: options.canvasMode === "docked" || options.canvasMode === "tabs" ? "docked" : "inline",
    } });
  });
  if (options.save) void handle.done.then(() => options.save?.(reply.id, "regenerate" in turn, options.streaming));
}
