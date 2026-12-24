import type { CanonicalMessage, MessagePart, SessionRecord, SurfaceState } from "../state/types";
import { validPart } from "../store/session-cache";
import { validateSnapshot } from "./export";
import type { SessionPage, SessionSnapshot } from "./types";

function check(valid: boolean): asserts valid {
  if (!valid) throw new Error("Invalid session API response");
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function readSession(value: unknown, etag?: string, expectedId?: string): SessionRecord {
  check(object(value) && text(value.id) && (expectedId === undefined || expectedId === value.id) &&
    text(value.title) && Number.isSafeInteger(value.createdAtMs) && Number.isSafeInteger(value.updatedAtMs) &&
    typeof value.pinned === "boolean" && typeof value.archived === "boolean" &&
    Array.isArray(value.tags) && value.tags.every(tag => typeof tag === "string") &&
    (value.modelId === null || text(value.modelId)) && object(value.modelParameters) &&
    (value.etag === undefined || text(value.etag)));
  const params = value.modelParameters;
  check(Object.values(params).every(v => typeof v === "string" || typeof v === "boolean" || Number.isFinite(v)));
  check(["temperature", "maxOutputTokens", "topP"].every(key =>
    params[key] === undefined || Number.isFinite(params[key])) &&
    (params.reasoningEffort === undefined || (text(params.reasoningEffort) &&
      ["off", "on", "low", "medium", "high"].includes(params.reasoningEffort))));
  const session = value as unknown as SessionRecord;
  return etag ? { ...session, etag } : session;
}

export function readPage(value: unknown): SessionPage {
  check(object(value) && Array.isArray(value.sessions) && (value.nextCursor === null || text(value.nextCursor)));
  return { sessions: value.sessions.map((row: unknown) => readSession(row)), nextCursor: value.nextCursor };
}

function readSurface(value: unknown): SurfaceState {
  check(object(value) && text(value.surfaceId) && text(value.catalogId) && typeof value.sendDataModel === "boolean" &&
    object(value.dataModel) && object(value.componentsById));
  const components = Object.entries(value.componentsById);
  for (const [id, item] of components) {
    check(object(item) && item.id === id && text(item.component));
  }
  return { ...value, componentsById: new Map(components) } as unknown as SurfaceState;
}

function readMessages(values: unknown[]): CanonicalMessage[] {
  const parents = new Map<string, string | null>();
  for (const m of values) {
    check(object(m) && text(m.id) && !parents.has(m.id) && Number.isSafeInteger(m.createdAtMs) &&
      (m.parentId === null || text(m.parentId)) && (m.modelId === undefined || text(m.modelId)) &&
      typeof m.role === "string" && ["user", "assistant", "system", "tool"].includes(m.role) && Array.isArray(m.parts));
    parents.set(m.id, m.parentId);
    const parts = new Set<string>();
    for (const part of m.parts as unknown[]) {
      check(object(part) && text(part.id) && !parts.has(part.id) && validPart(part as unknown as MessagePart));
      parts.add(part.id);
    }
  }
  // A snapshot may arrive in any order. Every chain must terminate at a root.
  const verified = new Set<string>();
  for (const id of parents.keys()) {
    let current: string | null = id;
    const chain = new Set<string>();
    while (current !== null && !verified.has(current)) {
      const parent = parents.get(current);
      check(parent !== undefined && !chain.has(current));
      chain.add(current);
      current = parent;
    }
    for (const key of chain) verified.add(key);
  }
  return values as CanonicalMessage[];
}

export function readSnapshot(value: unknown, id: string, etag?: string): SessionSnapshot {
  check(object(value) && Array.isArray(value.messages) && (value.surfaces === undefined || Array.isArray(value.surfaces)));
  const snapshot = {
    session: readSession(value.session, etag, id), messages: readMessages(value.messages),
    ...(value.surfaces && { surfaces: value.surfaces.map(readSurface) }),
  };
  validateSnapshot(snapshot, id);
  return snapshot;
}

export function readVersion(value: unknown, etag?: string): { etag?: string } {
  if (etag) return { etag };
  if (value === undefined) return {};
  check(object(value) && (value.etag === undefined || text(value.etag)));
  return value.etag ? { etag: value.etag } : {};
}
