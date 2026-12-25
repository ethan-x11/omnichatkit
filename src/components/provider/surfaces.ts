import { createContext } from "react";
import type { A2UIMessageProcessor } from "../../a2ui/processor";
import type { SurfaceChanges } from "../../core/sessions/types";
import type { SurfaceState } from "../../core/state/types";
import type { OmniChatStore } from "../../core/store/create-store";

interface Entry {
  /** Changed since it was last saved. */
  dirty: boolean;
  /** Set while another chat shows a surface with the same ID. */
  parked?: SurfaceState;
}

/** Knows which chat owns each surface, restores the surfaces of a loaded chat and collects what to save. */
export function createSurfaceKeeper(store: OmniChatStore, processor: A2UIMessageProcessor) {
  // Agents often reuse an ID such as "form" in every chat. The processor holds one of them at a time.
  const owners = new Map<string, string>();
  const chats = new Map<string, Map<string, Entry>>();
  const models = new Map<string, unknown>();
  const watched = new Set<string>();
  const listeners = new Set<() => void>();
  let quiet = false;
  let disposed = false;
  let seen: { surfaces?: unknown; active?: string | null; sessions: object } = { sessions: {} };

  function entry(sessionId: string, surfaceId: string) {
    let entries = chats.get(sessionId);
    if (!entries) chats.set(sessionId, entries = new Map<string, Entry>());
    let found = entries.get(surfaceId);
    if (!found) entries.set(surfaceId, found = { dirty: false });
    return found;
  }

  function changed(surfaceId: string) {
    const owner = owners.get(surfaceId);
    if (quiet || disposed || owner === undefined) return;
    entry(owner, surfaceId).dirty = true;
    for (const listener of listeners) listener();
  }

  function own(surfaceId: string, sessionId: string) {
    owners.set(surfaceId, sessionId);
    if (watched.has(surfaceId)) return;
    watched.add(surfaceId);
    const watch = () => {
      const model = processor.getSurface(surfaceId)?.model;
      // A surface that was deleted and created again has a new model.
      if (model && models.get(surfaceId) !== model) model.subscribe("/", () => { changed(surfaceId); });
      models.set(surfaceId, model);
    };
    watch();
    processor.subscribe(surfaceId, () => { watch(); changed(surfaceId); });
  }

  /** Draws or removes surfaces without counting that as a change. */
  function silently(run: () => void) {
    quiet = true;
    try {
      run();
    } finally {
      quiet = false;
    }
  }

  function remove(surfaceId: string) {
    silently(() => { processor.process({ version: "1.0", deleteSurface: { surfaceId } }); });
  }

  function park(surfaceId: string, owner: string) {
    const state = processor.getSurfaceState(surfaceId);
    if (!state) return;
    entry(owner, surfaceId).parked = state;
    remove(surfaceId);
  }

  /** Call before processing a createSurface message. */
  function claim(surfaceId: string, sessionId: string) {
    const owner = processor.getSurface(surfaceId) && owners.get(surfaceId);
    if (owner !== undefined && owner !== sessionId) {
      // A late reply for another chat must not take a surface away from the open one.
      if (store.getState().activeSessionId !== sessionId) return;
      park(surfaceId, owner);
    }
    own(surfaceId, sessionId);
  }

  function restore(sessionId: string, state: SurfaceState) {
    const { surfaceId } = state;
    if (chats.get(sessionId)?.get(surfaceId)?.parked) return;
    if (processor.getSurface(surfaceId)) {
      const owner = owners.get(surfaceId);
      if (owner === sessionId) return;
      if (owner === undefined) {
        // The app drew it before loading the chat, so its version is newer than the saved one.
        own(surfaceId, sessionId);
        changed(surfaceId);
        return;
      }
      park(surfaceId, owner);
    }
    own(surfaceId, sessionId);
    // A surface that is no longer valid, for example without its catalog, must not keep the chat from opening.
    silently(() => { processor.restoreSurface(state); });
  }

  function forget(sessionId: string, surfaceId?: string) {
    const entries = chats.get(sessionId);
    for (const [id, owner] of [...owners]) {
      if (owner !== sessionId || (surfaceId !== undefined && id !== surfaceId)) continue;
      remove(id);
      owners.delete(id);
    }
    if (surfaceId === undefined) chats.delete(sessionId);
    else entries?.delete(surfaceId);
  }

  /** Runs on each store change, before React draws the messages. */
  function sync() {
    const { a2ui: { surfacesById: surfaces }, activeSessionId: active, sessionsById: sessions } = store.getState();
    const previous = seen;
    seen = { surfaces, active, sessions };
    if (sessions !== previous.sessions) {
      for (const id of Object.keys(previous.sessions)) if (!Object.hasOwn(sessions, id)) forget(id);
    }
    if (active === null) return;
    if (surfaces !== previous.surfaces) for (const state of Object.values(surfaces)) restore(active, state);
    if (active !== previous.active) {
      for (const [surfaceId, { parked, dirty }] of chats.get(active) ?? []) {
        if (!parked) continue;
        const owner = owners.get(surfaceId);
        if (owner !== undefined && owner !== active) park(surfaceId, owner);
        chats.get(active)?.set(surfaceId, { dirty });
        own(surfaceId, active);
        silently(() => { processor.restoreSurface(parked); });
      }
    }
  }
  // Surfaces of a store that was filled before the first render, also on the server.
  sync();

  const read = (sessionId: string, surfaceId: string, { parked }: Entry) =>
    parked ?? (owners.get(surfaceId) === sessionId ? processor.getSurfaceState(surfaceId) : undefined);

  return {
    claim,
    ownerOf: (surfaceId: string) => owners.get(surfaceId),
    connect() {
      sync();
      return store.subscribe(sync);
    },
    /** Notified of every change that is not saved yet. */
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** Chats with unsaved changes. */
    unsaved: () => [...chats].flatMap(([id, entries]) => [...entries.values()].some(({ dirty }) => dirty) ? [id] : []),
    /** Returns the unsaved changes of a chat and counts them as saved. */
    take(sessionId: string): SurfaceChanges {
      const surfaces: SurfaceState[] = [];
      const removedIds: string[] = [];
      for (const [surfaceId, item] of chats.get(sessionId) ?? []) {
        if (disposed || !item.dirty) continue;
        item.dirty = false;
        const state = read(sessionId, surfaceId, item);
        if (state) surfaces.push(state);
        else {
          removedIds.push(surfaceId);
          chats.get(sessionId)?.delete(surfaceId);
        }
      }
      return { surfaces, removedIds };
    },
    /** Counts changes as unsaved again after a failure. */
    putBack(sessionId: string, { surfaces, removedIds }: SurfaceChanges) {
      for (const id of [...surfaces.map(({ surfaceId }) => surfaceId), ...removedIds]) entry(sessionId, id).dirty = true;
    },
    /** Every surface of a chat as it looks now. */
    list(sessionId: string): SurfaceState[] {
      return [...owners].flatMap(([surfaceId, owner]) => owner === sessionId ? processor.getSurfaceState(surfaceId) ?? [] : [])
        .concat([...chats.get(sessionId)?.values() ?? []].flatMap(({ parked }) => parked ?? []));
    },
    /** Lets the next load replace these surfaces. */
    discard(sessionId: string, surfaces: readonly SurfaceState[]) {
      for (const { surfaceId } of surfaces) forget(sessionId, surfaceId);
    },
    dispose() { disposed = true; },
  };
}

export type SurfaceKeeper = ReturnType<typeof createSurfaceKeeper>;
export const SurfaceKeeperContext = createContext<SurfaceKeeper | null>(null);
