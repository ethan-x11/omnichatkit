import type { MessagePart, SurfaceState } from "../state/types";
import type { SessionSnapshot } from "./types";

const roles = { user: "User", assistant: "Assistant", system: "System", tool: "Tool" };

export function validateSnapshot(snapshot: SessionSnapshot, expectedId: string) {
  if (!expectedId.trim() || snapshot.session.id !== expectedId ||
      snapshot.messages.some(message => message.sessionId !== expectedId)) {
    throw new Error("Session snapshot ID mismatch");
  }
  const surfaceIds = snapshot.surfaces?.map(surface => surface.surfaceId) ?? [];
  if (new Set(surfaceIds).size !== surfaceIds.length) throw new Error("Duplicate surface ID");
}

/** Surfaces keep their components in a Map, which JSON cannot hold. */
export function plainSurface(surface: SurfaceState) {
  return { ...surface, componentsById: Object.fromEntries(surface.componentsById) };
}

function byKey(_key: string, value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]));
}

// Escape untrusted Markdown syntax before adding our own headings and paragraph breaks.
function literal(text: string): string {
  return text.replace(/\r\n?/g, "\n").split("\n").map(line => line.trim()
    .replace(/([\\`*_{}[\]()#+.!|~:=-])/g, "\\$1")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")).join("\n");
}

function visiblePart(part: MessagePart): string {
  switch (part.type) {
    case "text": return literal(part.text);
    case "error": return literal(part.message);
    case "attachment": return literal(part.name);
    case "tool-call": return "Tool call";
    case "a2ui-surface": return "Interactive surface";
    case "reasoning": return "";
  }
}

/** JSON contains the full session. Markdown contains the visible transcript only. */
export function exportSession(snapshot: SessionSnapshot, format: "json" | "markdown"): string {
  const { session, messages, surfaces = [] } = snapshot;
  validateSnapshot(snapshot, session.id);
  if (format === "json") {
    const ordered = surfaces.map(plainSurface).sort((a, b) => a.surfaceId < b.surfaceId ? -1 : 1);
    return JSON.stringify({ session, messages, surfaces: ordered }, byKey, 2);
  }
  const blocks = ["# " + literal(session.title)];
  for (const message of messages) {
    const body = message.parts.map(visiblePart).filter(Boolean).join("\n\n");
    if (body) blocks.push("## " + roles[message.role], body);
  }
  return blocks.join("\n\n") + "\n";
}
