import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { prepareSessionFork } from "../../core/sessions/controller";
import type { SessionPage, SessionPatchInput, SessionSnapshot, SessionStorageAdapter } from "../../core/sessions/types";
import type { SessionRecord } from "../../core/state/types";
import { withToolCalls } from "../../core/tools/saved-calls";
import { useOmniChat } from "../../hooks/use-omni-chat";
import { useSessions } from "../../hooks/use-sessions";
import { SurfaceKeeperContext } from "../provider/surfaces";

type Task = () => Promise<void>;
type Edit = Pick<SessionPatchInput, "pinned" | "archived" | "tags" | "title">;
type Undo = { text: string; id?: string; restore?: Task; commit?: Task };

function usePage(storage: SessionStorageAdapter | undefined, query: string, archived: boolean) {
  const [page, setPage] = useState<SessionPage>({ sessions: [], nextCursor: null });
  const [loading, setLoading] = useState(!!storage);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const sequence = useRef(0);
  const previous = useRef<{ query: string; archived: boolean; storage: SessionStorageAdapter } | null>(null);

  async function read(cursor?: string) {
    if (!storage) return;
    const token = ++sequence.current;
    setFailed(false);
    // Keep existing rows mounted on mutation refresh so keyboard focus survives.
    setLoading(previous.current?.storage !== storage || previous.current.query !== query || previous.current.archived !== archived);
    try {
      const next = await storage.list({ limit: 30, query, archived, ...(cursor && { cursor }) });
      if (sequence.current !== token) return;
      previous.current = { query, archived, storage };
      setPage(current => cursor ? { ...next, sessions: [...current.sessions, ...next.sessions] } : next);
    } catch {
      if (token === sequence.current) setFailed(true);
    } finally {
      if (token === sequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    void read();
    return () => { sequence.current++; };
  }, [storage, query, archived, version]);

  return { page, loading: !!storage && loading, failed: !!storage && failed, refresh: () => { setVersion(v => v + 1); }, read };
}

export function useDirectory(source: SessionStorageAdapter | undefined, close: () => void) {
  const { store, wrapStorage } = useOmniChat();
  const surfaces = useContext(SurfaceKeeperContext);
  const storage = useMemo(() => source && wrapStorage(source), [source, wrapStorage]);
  const { sessions, activeSessionId } = useSessions();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [archived, setArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<Undo>();
  const [optimistic, setOptimistic] = useState<SessionRecord>();
  const [retry, setRetry] = useState<Task>();
  const [conflict, setConflict] = useState<SessionRecord>();
  const { page, loading, failed, refresh, read } = usePage(storage, query, archived);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); }, 200);
    return () => { clearTimeout(timer); };
  }, [search]);

  // A first prompt creates a local record after the current adapter page was read.
  const records = new Map((storage ? page.sessions : []).map(row => [row.id, row]));
  for (const session of sessions) records.set(session.id, session);
  const rows = [...records.values()].filter(s => s.archived === archived &&
    s.title.toLowerCase().includes(query.toLowerCase()));
  const visible = rows
    .map(s => optimistic?.id === s.id ? optimistic : s)
    .filter(s => s.id !== undo?.id && s.archived === archived)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAtMs - a.updatedAtMs);

  async function run(task: Task) {
    if (busy) return;
    setBusy(true);
    setRetry(undefined);
    try {
      await task();
    } catch {
      setRetry(() => task);
    } finally {
      setOptimistic(undefined);
      setBusy(false);
    }
  }

  function load(snapshot: SessionSnapshot) {
    store.stopStream();
    store.dispatch({ type: "session/load", snapshot });
  }

  async function select(session?: SessionRecord) {
    if (!session || !storage || Object.hasOwn(store.getState().sessionsById, session.id)) {
      await store.selectSession(session?.id ?? null);
    } else {
      const snapshot = await storage.get(session.id);
      if (!snapshot || snapshot.session.id !== session.id) throw new Error("Session unavailable");
      if (!mounted.current) return;
      load(snapshot);
    }
    close();
  }

  function resolve(record: SessionRecord, choice: "fork" | "reload") {
    let fork: ReturnType<typeof prepareSessionFork> | undefined;
    setConflict(undefined);
    void run(async () => {
      if (!storage) return;
      const { id } = record;
      const state = store.getState();
      const snapshot = choice === "fork" && state.hydratedSessionIds.includes(id)
        ? { session: record, surfaces: surfaces?.list(id) ?? [], messages: Object.values(state.messagesById)
          .filter(m => m.sessionId === id).map(m => withToolCalls(m, state.toolCallsById)) }
        : await storage.get(id);
      if (!snapshot || snapshot.session.id !== id) throw new Error("Session unavailable");
      if (choice === "fork") fork ??= prepareSessionFork(storage, { ...snapshot, session: record });
      const next = fork ? await fork() : snapshot;
      if (!mounted.current) return;
      if (!fork) surfaces?.discard(id, snapshot.surfaces ?? []);
      load(next);
      refresh();
    });
  }

  async function change(record: SessionRecord, patch?: Edit, reverse?: Edit) {
    const { id } = record;
    setUndo(undefined);
    setOptimistic({ ...record, ...patch });
    let saved = { ...record, ...patch, updatedAtMs: Date.now() };
    if (storage && !id.startsWith("draft_")) {
      try {
        if (patch) saved = await storage.update(id, patch, record.etag);
        else await storage.delete(id, record.etag);
        if (saved.id !== id) throw new Error("Session ID mismatch");
      } catch (error) {
        if (!error || typeof error !== "object" || !("status" in error) || error.status !== 412) throw error;
        setConflict(saved);
        return;
      }
      refresh();
    }
    if (!patch) {
      if (store.getState().activeSessionId === id) store.stopStream();
      store.dispatch({ type: "session/remove", sessionId: id });
      return;
    }
    // A metadata response can predate a local model switch.
    const current = store.getState().sessionsById[id];
    if (current) store.dispatch({ type: "session/upsert", session: { ...saved,
      modelId: current.modelId, modelParameters: current.modelParameters } });
    if (reverse) setUndo({ text: "Session updated", restore: () => change(saved, reverse) });
  }

  return {
    rows: visible, activeSessionId, search, setSearch, query, archived, setArchived, loading,
    pending: busy || !!conflict || !!undo?.commit,
    more: page.nextCursor ? () => { void read(page.nextCursor ?? undefined); } : undefined,
    failed: failed || !!retry, retry: () => { if (retry) void run(retry); else refresh(); },
    select: (record?: SessionRecord) => { void run(() => select(record)); },
    update: (record: SessionRecord, patch: Edit, reverse?: Edit) => { void run(() => change(record, patch, reverse)); },
    remove: (record: SessionRecord) => {
      setUndo({ text: "Session deleted", id: record.id, commit: () => change(record) });
    },
    undo: undo?.text,
    dismiss(restore: boolean) {
      const task = restore ? undo?.restore : undo?.commit;
      setUndo(undefined);
      if (task) void run(task);
    },
    conflict: conflict && ((choice: "fork" | "reload") => { resolve(conflict, choice); }),
  };
}
