import { useEffect, useRef } from "react";
import { ReasoningExtractor } from "../../core/reasoning/extractor";
import { defaultSessionTitle } from "../../core/sessions/controller";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import type { TelemetrySink } from "../../core/telemetry/sink";
import type { TransportAdapter, TransportSendRequest } from "../../core/transport";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { textOf } from "../chat-manager/turn";

export interface SessionTitleRequest {
  /** The user's first message. */
  prompt: string;
  /** Aborts when the chat unmounts or after 60 seconds. */
  signal: AbortSignal;
}

/** An empty title keeps the current one. */
export type SessionTitleGenerator = (request: SessionTitleRequest) => string | Promise<string>;

const instructions = `Write a title for this conversation in 3 to 6 words, in the user's language.
Name the topic, not the action. No quotes, no emoji, no full stop.
Return only the title.`;

// The u flag never cuts a character in half, which some servers reject.
const excerpt = (text: string) => /^.{0,2000}/su.exec(text)?.[0] ?? "";

/** Uses its own thread, so the request never joins the conversation the agent remembers. */
async function askAgent(transport: TransportAdapter, options: Pick<TransportSendRequest, "streaming" | "forwardedProps">,
  { prompt, signal }: SessionTitleRequest) {
  const id = "title_" + crypto.randomUUID();
  let text = "";
  const parser = new ReasoningExtractor({ onEvent(event) {
    if (event.type === "error") throw new Error("Title request failed");
    if (event.type === "text-delta") text += event.delta;
  } });
  // A2A and MCP send only the last user message, so the instructions share it with the prompt.
  const content = `${instructions}\n\n<conversation>\nUser: ${excerpt(prompt)}\n</conversation>`;
  for await (const event of transport.send({ ...options, threadId: id, runId: id, signal,
    messages: [{ id, role: "user", content }] })) parser.push(event);
  parser.finish();
  const line = text.trim().split("\n")[0] ?? "";
  const title = line.slice(0, 200).replace(/^(title:|topic:|[\s"'“”‘’«»*#_`.])+|[\s"'“”‘’«»*_`.。]+$/gi, "");
  // A longer line is a sentence to the user, not a title.
  return title.length > 80 ? "" : title;
}

interface TitleConfig {
  generateTitle?: boolean | SessionTitleGenerator | undefined;
  telemetry?: TelemetrySink | undefined;
}

/** Names a chat after its first reply. `write` runs one storage write at a time. */
export function useSessionTitle({ generateTitle, telemetry }: TitleConfig,
  storage: SessionStorageAdapter | undefined, write: (task: () => Promise<void>) => Promise<void>) {
  const { store, transport } = useOmniChat();
  const mounted = useRef<AbortController>(null);
  useEffect(() => {
    const controller = mounted.current = new AbortController();
    return () => { controller.abort(); };
  }, []);

  return async (replyId: string, streaming: boolean | undefined) => {
    const { messagesById, sessionsById, stream } = store.getState();
    const reply = messagesById[replyId];
    const first = reply?.parentId && messagesById[reply.parentId];
    if (!generateTitle || !storage || !mounted.current || stream.lastError || !first || first.parentId) return;
    const { sessionId } = reply;
    const prompt = textOf(first);
    const original = sessionsById[sessionId]?.title;
    // Any other title came from the user, the server or onBeforePersist. Keep it.
    if (!prompt || original !== defaultSessionTitle(prompt)) return;
    const signal = AbortSignal.any([mounted.current.signal, AbortSignal.timeout(60_000)]);
    const request = { prompt, signal };
    const modelId = sessionsById[sessionId]?.modelId;
    try {
      const title = (await (generateTitle === true ?
        askAgent(transport, { streaming, forwardedProps: modelId ? { modelId } : {} }, request) : generateTitle(request))).trim();
      await write(async () => {
        const session = store.getState().sessionsById[sessionId];
        if (!title || signal.aborted || session?.title !== original) return;
        const saved = await storage.update(sessionId, { title }, session.etag);
        const current = store.getState().sessionsById[sessionId];
        // The response can predate a local model switch.
        if (current) store.dispatch({ type: "session/upsert", session: { ...current, ...saved, id: sessionId,
          modelId: current.modelId, modelParameters: current.modelParameters } });
      });
    } catch {
      // The trimmed first message stays. Request errors have already reached onError.
      if (!signal.aborted) telemetry?.recordMetric("chat.session.title_error", 1);
    }
  };
}
