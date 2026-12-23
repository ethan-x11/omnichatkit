import type { CanonicalMessage, SessionRecord, SurfaceState } from "../state/types";
import type { SessionHydrationPayload } from "../store/session-cache";

export interface SessionSnapshot extends SessionHydrationPayload {
  session: SessionRecord;
  /** Only the surfaces belonging to this conversation. */
  surfaces?: readonly SurfaceState[];
}

export type SessionCreateInput = Omit<SessionRecord, "id" | "etag">;
export type SessionPatchInput = Partial<Pick<SessionRecord,
  "title" | "pinned" | "archived" | "tags" | "modelId" | "modelParameters">>;

export interface SessionPage {
  sessions: SessionRecord[];
  nextCursor: string | null;
}

export interface SessionStorageAdapter {
  readonly mode: "disabled" | "memory" | "api" | "custom";
  list(params: { cursor?: string; limit: number; query?: string; archived?: boolean; tag?: string }): Promise<SessionPage>;
  get(sessionId: string): Promise<SessionSnapshot | null>;
  create(session: SessionCreateInput, idempotencyKey: string): Promise<SessionRecord>;
  update(sessionId: string, patch: SessionPatchInput, etag?: string): Promise<SessionRecord>;
  delete(sessionId: string, etag?: string): Promise<void>;
  appendMessages(sessionId: string, messages: CanonicalMessage[], etag?: string): Promise<{ etag?: string }>;
}

export type SessionStatus =
  | "UNINITIALIZED" | "DRAFT" | "SWITCHING" | "ACTIVE_SYNCED" | "OPTIMISTIC_DIRTY"
  | "CONFLICT_PAUSED" | "SYNC_ERROR" | "ARCHIVED" | "DELETED";

export interface SessionState {
  status: SessionStatus;
  session: SessionRecord | null;
  messages: readonly CanonicalMessage[];
  surfaces: readonly SurfaceState[];
}
