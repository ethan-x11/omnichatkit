import { createStore } from "zustand/vanilla";
import type { CanonicalMessage, SessionRecord } from "../state/types";
import { validateSnapshot } from "./export";
import type { SessionPatchInput, SessionSnapshot, SessionState, SessionStatus, SessionStorageAdapter } from "./types";

export interface SessionControllerOptions {
  adapter: SessionStorageAdapter;
  generateTitle?: (firstTurn: string) => string | Promise<string>;
  now?: () => number;
  nanoid?: () => string;
}

export interface SessionTitleUpdate {
  type: "session-title-updated";
  sessionId: string;
  title: string;
}

const untitled = "New chat";

function randomId(): string {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-";
  const host = globalThis as unknown as { crypto: { getRandomValues(bytes: Uint8Array): Uint8Array } };
  const bytes = host.crypto.getRandomValues(new Uint8Array(21));
  return Array.from(bytes, byte => alphabet.charAt(byte & 63)).join("");
}

export function defaultSessionTitle(firstTurn: string): string {
  const text = firstTurn.trim().replace(/\s+/g, " ");
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let title = "";
  let count = 0;
  for (const { segment } of graphemes.segment(text)) {
    title += segment;
    if (++count === 48) break;
  }
  return title || untitled;
}

function synced(snapshot: SessionSnapshot, expectedId = snapshot.session.id): SessionState {
  validateSnapshot(snapshot, expectedId);
  return {
    status: snapshot.session.archived ? "ARCHIVED" : "ACTIVE_SYNCED",
    session: snapshot.session, messages: snapshot.messages, surfaces: snapshot.surfaces ?? [],
  };
}

/** Reuse the same fork ID and message IDs when retrying a partially acknowledged write. */
export function prepareSessionFork(adapter: SessionStorageAdapter, local: SessionSnapshot, now = Date.now, nanoid = randomId) {
  const { id, title, pinned, tags, modelId, modelParameters } = local.session;
  const time = now();
  const input = { title, pinned, tags, modelId, modelParameters, createdAtMs: time, updatedAtMs: time, archived: false };
  const key = "draft_" + nanoid();
  const ids = new Map(local.messages.map(message => [message.id, "msg_" + nanoid()]));
  function remap(messageId: string) {
    const mapped = ids.get(messageId);
    if (!mapped) throw new Error("Invalid fork message reference");
    return mapped;
  }
  const copies = local.messages.map(message => ({
    ...message, id: remap(message.id), parentId: message.parentId === null ? null : remap(message.parentId),
  }));
  let fork: SessionRecord | undefined;
  let version: { etag?: string } | undefined;
  return async () => {
    const saved = fork ?? await adapter.create(input, key);
    if (!saved.id.trim() || saved.id === id) throw new Error("Expected a new fork ID");
    fork = saved;
    const messages = copies.map(message => ({ ...message, sessionId: saved.id }));
    // Appending twice would duplicate the messages, so a retry after a later failure skips it.
    version ??= messages.length ? await adapter.appendMessages(saved.id, messages, saved.etag) : {};
    if (local.surfaces?.length) await adapter.saveSurfaces?.(saved.id, { surfaces: local.surfaces, removedIds: [] });
    return { ...local, session: { ...saved, ...version }, messages };
  };
}

export function createSessionController({
  adapter, generateTitle = defaultSessionTitle, nanoid = randomId, now = Date.now,
}: SessionControllerOptions) {
  const empty: SessionState = { status: "UNINITIALIZED", session: null, messages: [], surfaces: [] };
  const store = createStore<SessionState>(() => empty);
  let stable = empty;
  let revision = 0;
  let retryTask: (() => Promise<void>) | undefined;
  let pendingTitle: SessionTitleUpdate | undefined;
  let conflicted: SessionState | undefined;

  function requireSession(...allowed: SessionStatus[]): SessionRecord {
    const { session, status } = store.getState();
    if (!session || !allowed.includes(status)) throw new Error("Cannot modify session in " + status);
    return session;
  }

  function beginSelection() {
    if (store.getState().status === "OPTIMISTIC_DIRTY") throw new Error("Session write pending");
    ++revision;
    retryTask = undefined;
    pendingTitle = undefined;
    conflicted = undefined;
  }

  function commit(next: SessionState) {
    if (pendingTitle && next.session?.id === pendingTitle.sessionId) {
      next = { ...next, session: { ...next.session, title: pendingTitle.title } };
    }
    pendingTitle = undefined;
    stable = next;
    store.setState(next, true);
  }

  // Selections may supersede reads. Writes are serialized against the last acknowledged snapshot.
  async function sync(pending: () => SessionState, run: () => Promise<SessionState>): Promise<void> {
    const operation = ++revision;
    retryTask = undefined;
    store.setState(pending(), true);
    let next: SessionState;
    try {
      next = await run();
    } catch (cause) {
      if (revision !== operation) return;
      const conflict = typeof cause === "object" && cause !== null && "status" in cause && cause.status === 412;
      if (conflict) conflicted = store.getState();
      else retryTask = () => sync(pending, run);
      store.setState({ ...stable, status: conflict ? "CONFLICT_PAUSED" : "SYNC_ERROR" }, true);
      throw new Error(conflict ? "Session conflict. Reload or fork to continue." : "Session sync failed", { cause });
    }
    if (revision !== operation) return;
    commit(next);
  }

  async function retry() {
    if (!retryTask) throw new Error("No retryable operation");
    await retryTask();
  }

  /** Reload discards the rejected edit. Fork copies it and the local transcript into a new session. */
  async function resolveConflict(resolution: "reload" | "fork") {
    const local = conflicted;
    if (!local?.session) throw new Error("Missing session conflict");
    if (resolution === "reload") return switchSession(local.session.id);
    const fork = prepareSessionFork(adapter, { session: local.session, messages: local.messages, surfaces: local.surfaces }, now, nanoid);
    beginSelection();
    await sync(() => ({ ...local, status: "OPTIMISTIC_DIRTY" }), async () => synced(await fork()));
  }

  async function switchSession(id: string) {
    if (!id.trim()) throw new Error("Missing session ID");
    beginSelection();
    await sync(() => ({ ...stable, status: "SWITCHING" }), async () => {
      const snapshot = await adapter.get(id);
      if (!snapshot) throw new Error("Session unavailable");
      return synced(snapshot, id);
    });
  }

  async function createSession({ lazy = true } = {}): Promise<SessionRecord> {
    beginSelection();
    const time = now();
    const input = { title: untitled, createdAtMs: time, updatedAtMs: time, tags: [],
      archived: false, pinned: false, modelId: null, modelParameters: {} };
    const draft = { ...input, id: "draft_" + nanoid() };
    stable = { ...empty, status: "DRAFT", session: draft };
    if (lazy) {
      commit(stable);
      return draft;
    }
    await sync(() => ({ ...stable, status: "OPTIMISTIC_DIRTY" }), async () => {
      const session = await adapter.create(input, draft.id);
      return synced({ session, messages: [] });
    });
    return requireSession("ACTIVE_SYNCED");
  }

  async function submitPrompt(text: string, parentId?: string) {
    if (!text.trim()) throw new Error("Empty prompt");
    let session = requireSession("DRAFT", "ACTIVE_SYNCED");
    const { messages } = stable;
    if (parentId !== undefined && !messages.some(message => message.id === parentId)) {
      throw new Error("Unknown parent message");
    }
    const message: CanonicalMessage = {
      id: "msg_" + nanoid(), sessionId: session.id, createdAtMs: now(), role: "user",
      parentId: parentId ?? messages.at(-1)?.id ?? null,
      parts: [{ id: "text", type: "text", text, isStreaming: false }],
    };
    let needsTitle = !messages.length && session.title === untitled;
    let title: string | undefined;
    const withPrompt = () => [...messages, { ...message, sessionId: session.id }];
    await sync(() => ({ ...stable, status: "OPTIMISTIC_DIRTY", messages: withPrompt() }), async () => {
      if (needsTitle) {
        title ??= (await generateTitle(text)).trim() || defaultSessionTitle(text);
        const { id, etag, ...input } = session;
        const draft = stable.status === "DRAFT";
        const saved = draft ? await adapter.create({ ...input, title }, id)
          : await adapter.update(id, { title }, etag);
        // Creation and append are separate acknowledgements. Retry only the unfinished step.
        stable = synced({ ...stable, session: saved }, draft ? saved.id : id);
        session = saved;
        needsTitle = false;
        store.setState({ ...stable, status: "OPTIMISTIC_DIRTY", messages: withPrompt() }, true);
      }
      const result = await adapter.appendMessages(session.id, [{ ...message, sessionId: session.id }], session.etag);
      const saved = { ...session, updatedAtMs: message.createdAtMs };
      if (result.etag !== undefined) saved.etag = result.etag;
      return synced({ ...stable, session: saved, messages: withPrompt() });
    });
  }

  async function updateSession(patch: SessionPatchInput) {
    const session = requireSession("ACTIVE_SYNCED", "ARCHIVED");
    if (session.archived && patch.archived !== false) throw new Error("Restore the session first");
    await sync(() => ({ ...stable, status: "OPTIMISTIC_DIRTY", session: { ...session, ...patch } }), async () => {
      const saved = await adapter.update(session.id, patch, session.etag);
      return synced({ ...stable, session: saved }, session.id);
    });
  }

  async function deleteSession() {
    const session = requireSession("DRAFT", "ACTIVE_SYNCED", "ARCHIVED");
    const deleted: SessionState = { ...empty, status: "DELETED" };
    if (stable.status === "DRAFT") {
      commit(deleted);
      return;
    }
    await sync(() => ({ ...stable, status: "OPTIMISTIC_DIRTY" }), async () => {
      if (adapter.mode === "api") await adapter.delete(session.id, session.etag);
      else await adapter.delete(session.id);
      return deleted;
    });
  }

  function applyTitleUpdate(event: SessionTitleUpdate) {
    const { session, status } = store.getState();
    if (!stable.session || session?.id !== event.sessionId || !event.title.trim() ||
        !["ACTIVE_SYNCED", "OPTIMISTIC_DIRTY", "ARCHIVED"].includes(status) || stable.status === "DRAFT") return;
    if (status === "OPTIMISTIC_DIRTY") pendingTitle = event;
    stable = { ...stable, session: { ...stable.session, title: event.title } };
    store.setState({ session: { ...session, title: event.title } });
  }

  return {
    getState: store.getState, getInitialState: store.getInitialState, subscribe: store.subscribe,
    createSession, switchSession, submitPrompt, updateSession, deleteSession, applyTitleUpdate, retry, resolveConflict,
  };
}

export type SessionController = ReturnType<typeof createSessionController>;
