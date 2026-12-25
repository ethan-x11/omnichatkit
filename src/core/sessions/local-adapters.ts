import type { CanonicalMessage, SessionRecord, SurfaceState } from "../state/types";
import type { SessionStorageAdapter } from "./types";

type LocalMode = "disabled" | "memory";
type LocalRecord = SessionRecord & { etag: string };
type LocalAdapter<M extends LocalMode> = Required<SessionStorageAdapter> & { readonly mode: M; clear(): void };
type Position = Pick<SessionRecord, "pinned" | "updatedAtMs" | "id">;

interface Thread {
  key: string;
  session: LocalRecord;
  messages: Map<string, CanonicalMessage>;
  surfaces: Map<string, SurfaceState>;
}

// Capture inputs synchronously and deliver validation failures as adapter promise rejections.
function localMethod<Args extends unknown[], Result>(run: (...args: Args) => Result) {
  return (...args: Args) => new Promise<Result>(resolve => { resolve(run(...args)); });
}

function copyRecord(session: LocalRecord): LocalRecord {
  if (!session.title.trim() || !Number.isSafeInteger(session.updatedAtMs) ||
      typeof session.pinned !== "boolean" || typeof session.archived !== "boolean" ||
      !Array.isArray(session.tags) || session.tags.some(tag => typeof tag !== "string")) {
    throw new Error("Invalid session metadata");
  }
  return { ...session, tags: [...session.tags], modelParameters: { ...session.modelParameters } };
}

/** Tool results, surface data and components are plain JSON. */
function copyJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function copyMessage(message: CanonicalMessage): CanonicalMessage {
  return { ...message, parts: message.parts.map(part => part.type === "tool-call" ? copyJson(part) : { ...part }) };
}

function copySurface(surface: SurfaceState): SurfaceState {
  return { ...surface, dataModel: copyJson(surface.dataModel), componentsById: new Map(surface.componentsById) };
}

function compare(a: Position, b: Position): number {
  return Number(b.pinned) - Number(a.pinned) || b.updatedAtMs - a.updatedAtMs ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// A sort position still resolves when the last row of the previous page was deleted.
function parseCursor(cursor: string): Position {
  const match = /^([01]):(-?\d+):(memory_\d+)$/.exec(cursor);
  if (!match?.[3] || !Number.isSafeInteger(Number(match[2]))) throw new Error("Invalid session cursor");
  return { pinned: match[1] === "1", updatedAtMs: Number(match[2]), id: match[3] };
}

function createLocalAdapter<M extends LocalMode>(mode: M, now: () => number): LocalAdapter<M> {
  const threads = new Map<string, Thread>();
  const byKey = new Map<string, Thread>();
  let sequence = 0;

  function clear() {
    threads.clear();
    byKey.clear();
  }

  function requireThread(id: string, etag?: string) {
    const thread = threads.get(id);
    if (!thread) throw new Error("Unknown session");
    if (etag !== undefined && thread.session.etag !== etag) {
      throw Object.assign(new Error("Stale session version"), { status: 412 });
    }
    return thread;
  }

  function revised(session: LocalRecord): LocalRecord {
    return copyRecord({ ...session, updatedAtMs: now(), etag: String(Number(session.etag) + 1) });
  }

  return {
    mode,
    clear,
    list: localMethod(({ limit, cursor, query, archived = false, tag }) => {
      if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid session page limit");
      if (mode === "disabled") return { sessions: [], nextCursor: null };
      const after = cursor === undefined ? null : parseCursor(cursor);
      const search = query?.trim().toLowerCase();
      const matches = Array.from(threads.values(), thread => thread.session).filter(session =>
        session.archived === archived && (tag === undefined || session.tags.includes(tag)) &&
        (!search || session.title.toLowerCase().includes(search)) &&
        (!after || compare(session, after) > 0)
      ).sort(compare);
      const sessions = matches.slice(0, limit).map(copyRecord);
      const last = sessions.at(-1);
      const nextCursor = last && matches.length > limit
        ? [Number(last.pinned), last.updatedAtMs, last.id].join(":") : null;
      return { sessions, nextCursor };
    }),
    get: localMethod(id => {
      const thread = threads.get(id);
      return thread ? {
        session: copyRecord(thread.session), messages: Array.from(thread.messages.values(), copyMessage),
        ...(thread.surfaces.size && { surfaces: Array.from(thread.surfaces.values(), copySurface) }),
      } : null;
    }),
    create: localMethod((input, key) => {
      if (!key.trim()) throw new Error("Missing session creation key");
      const existing = byKey.get(key);
      if (existing) return copyRecord(existing.session);
      const id = mode + "_" + String(++sequence);
      const session = copyRecord({ ...input, id, etag: "1" });
      if (mode === "disabled") clear();
      const thread: Thread = { key, session, messages: new Map(), surfaces: new Map() };
      threads.set(id, thread);
      byKey.set(key, thread);
      return copyRecord(session);
    }),
    update: localMethod((id, patch, etag) => {
      const thread = requireThread(id, etag);
      const { createdAtMs, etag: version } = thread.session;
      thread.session = revised({ ...thread.session, ...patch, id, createdAtMs, etag: version });
      return copyRecord(thread.session);
    }),
    delete: localMethod(id => {
      const thread = requireThread(id);
      byKey.delete(thread.key);
      threads.delete(id);
    }),
    appendMessages: localMethod((id, messages, etag) => {
      const thread = requireThread(id, etag);
      if (!messages.length) return { etag: thread.session.etag };
      const pending = new Map<string, CanonicalMessage>();
      for (const message of messages) {
        if (message.sessionId !== id || !message.id.trim() || thread.messages.has(message.id) || pending.has(message.id)) {
          throw new Error("Invalid or duplicate session message");
        }
        if (message.parentId !== null && !thread.messages.has(message.parentId) && !pending.has(message.parentId)) {
          throw new Error("Unknown parent message");
        }
        pending.set(message.id, copyMessage(message));
      }
      const session = revised(thread.session);
      for (const [key, message] of pending) thread.messages.set(key, message);
      thread.session = session;
      return { etag: session.etag };
    }),
    saveSurfaces: localMethod((id, { surfaces, removedIds }) => {
      const thread = requireThread(id);
      for (const surface of surfaces) thread.surfaces.set(surface.surfaceId, copySurface(surface));
      for (const surfaceId of removedIds) thread.surfaces.delete(surfaceId);
    }),
  };
}

/** One ephemeral thread without a history listing. Call clear() on unmount. */
export function createDisabledSessionAdapter(): LocalAdapter<"disabled"> {
  return createLocalAdapter("disabled", Date.now);
}

/** Lists active sessions by default, pins first, with case-insensitive title search and exact tag matching. */
export function createMemorySessionAdapter({ now = Date.now } = {}): LocalAdapter<"memory"> {
  return createLocalAdapter("memory", now);
}
