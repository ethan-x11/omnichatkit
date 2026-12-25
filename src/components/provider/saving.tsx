import { useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createMemorySessionAdapter } from "../../core/sessions/local-adapters";
import type { SessionStorageAdapter } from "../../core/sessions/types";
import { withToolCalls } from "../../core/tools/saved-calls";
import type { TelemetrySink } from "../../core/telemetry/sink";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { ChatOptionsContext } from "../chat-manager/options";
import { useSessionTitle, type SessionTitleGenerator } from "./session-title";
import { SurfaceKeeperContext } from "./surfaces";

export type SessionStorageOption = SessionStorageAdapter | { mode: "disabled" | "memory" };

/** Undefined when nothing is saved. */
export function useSessionSource(option: SessionStorageOption | undefined) {
  const source = option && "list" in option ? option : option?.mode;
  return useMemo(() => source === "memory" ? createMemorySessionAdapter() :
    !source || source === "disabled" || source.mode === "disabled" ? undefined : source, [source]);
}

interface SavingProps {
  source: SessionStorageAdapter | undefined;
  generateTitle?: boolean | SessionTitleGenerator | undefined;
  telemetry?: TelemetrySink | undefined;
  children: ReactNode;
}

/** Saves each turn of the chats below it and names new chats. */
export function Saving({ source, generateTitle, telemetry, children }: SavingProps) {
  const { store, wrapStorage } = useOmniChat();
  const storage = useMemo(() => source && wrapStorage(source), [source, wrapStorage]);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState<() => void>();
  const surfaces = useContext(SurfaceKeeperContext);
  const [surfacesFailed, setSurfacesFailed] = useState(false);
  const writes = useRef(Promise.resolve());
  // Each write needs the session version returned by the one before it.
  const write = (task: () => Promise<void>) => writes.current = writes.current.then(task, task);
  const nameSession = useSessionTitle({ generateTitle, telemetry }, storage, write);

  function save(replyId: string, replyOnly: boolean, retrying = false) {
    // Set before queueing, so no message is sent ahead of an unsaved reply.
    setSaving(true);
    void write(() => append(replyId, replyOnly, retrying)).finally(() => { setSaving(false); });
  }

  async function append(replyId: string, replyOnly: boolean, retrying: boolean) {
    if (!storage) return;
    const { messagesById, sessionsById, toolCallsById } = store.getState();
    const reply = messagesById[replyId];
    if (!reply) { setRetry(undefined); return; }
    const parent = reply.parentId && messagesById[reply.parentId];
    const session = sessionsById[reply.sessionId];
    if (!session) return;
    try {
      // Appending cannot overwrite another device's edits, so a retry adopts its version instead of failing again.
      const latest = retrying ? (await storage.get(session.id))?.session : undefined;
      const messages = (!replyOnly && parent ? [parent, reply] : [reply]).map(message => withToolCalls(message, toolCallsById));
      const version = await storage.appendMessages(session.id, messages, (latest ?? session).etag);
      const current = store.getState().sessionsById[session.id];
      if (current && version.etag) store.dispatch({ type: "session/upsert", session: { ...current, ...latest,
        modelId: current.modelId, modelParameters: current.modelParameters, etag: version.etag } });
      setRetry(undefined);
      saveSurfaces();
    } catch {
      setRetry(() => () => { save(replyId, replyOnly, true); });
    }
  }

  /** Surfaces change outside a reply too, when somebody types or an agent answers a button. */
  function saveSurfaces() {
    for (const id of storage?.saveSurfaces && surfaces ? surfaces.unsaved() : []) {
      const exists = () => Object.hasOwn(store.getState().sessionsById, id);
      if (!exists() || id.startsWith("draft_")) continue;
      // Read now. The surfaces are gone by the time the queue runs if the chat is leaving the page.
      const changes = surfaces?.take(id);
      void write(async () => {
        if (!changes || !exists()) return;
        try {
          await storage?.saveSurfaces?.(id, changes);
          setSurfacesFailed(false);
        } catch {
          surfaces?.putBack(id, changes);
          setSurfacesFailed(true);
        }
      });
    }
  }

  // A layout effect, because its cleanup still finds the surfaces when the provider unmounts.
  useLayoutEffect(() => {
    if (!storage?.saveSurfaces || !surfaces) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      clearTimeout(timer);
      saveSurfaces();
    }
    function wait() {
      clearTimeout(timer);
      // The end of a reply saves everything that changed while it streamed.
      timer = setTimeout(() => { if (store.getState().stream.activeMessageId) wait(); else flush(); }, 1000);
    }
    const leave = () => { if (document.visibilityState === "hidden") flush(); };
    const unsubscribe = surfaces.subscribe(wait);
    if (surfaces.unsaved().length) wait();
    document.addEventListener("visibilitychange", leave);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", leave);
      flush();
    };
  }, [storage, surfaces, store]);

  return <ChatOptionsContext value={{ source, storage, saving, retry, retrySurfaces: surfacesFailed ? saveSurfaces : undefined,
    ...(storage && { save: (id, replyOnly, streaming) => { save(id, replyOnly); void nameSession(id, streaming); } }) }}>
    {children}
  </ChatOptionsContext>;
}
