import { expect, test } from "vitest";
import { exportSession, type SessionSnapshot, type SurfaceState } from "../../../../src/core";

const snapshot: SessionSnapshot = {
  session: {
    id: "s", title: "[unsafe](javascript:alert(1))", createdAtMs: 0, updatedAtMs: 0,
    archived: false, pinned: false, tags: [], modelId: null, modelParameters: {},
  },
  messages: [{
    id: "m", sessionId: "s", parentId: null, role: "user", createdAtMs: 2,
    parts: [
      { type: "text", id: "t", isStreaming: false, text: "<script>alert(1)</script>\n# Heading\n![image](https://example.test)" },
      { type: "attachment", id: "file", name: "note.txt", mimeType: "text/plain", sizeBytes: 1, url: "file:///secret" },
      { type: "error", id: "err", code: "TEST", recoverable: true, message: "<b>Failure</b>" },
      { type: "tool-call", id: "call", toolCallId: "abc" },
      { type: "reasoning", id: "r", status: "complete", text: "internal", startedAtMs: 2, durationMs: 3 },
      { type: "a2ui-surface", id: "surface", surfaceId: "a", placement: "inline" },
    ],
  }],
};

function surface(surfaceId: string, keys: string[]): SurfaceState {
  return {
    surfaceId, catalogId: "catalog", sendDataModel: false,
    componentsById: new Map(keys.map(id => [id, { id, component: "Text" }])),
    dataModel: Object.fromEntries(keys.map(key => [key, { value: key }])),
  };
}

test("JSON preserves canonical parts and A2UI snapshots independent of object and Map insertion order", () => {
  const a = surface("a", ["z", "x"]);
  const b = surface("b", ["e"]);
  const first = exportSession({ ...snapshot, surfaces: [b, a] }, "json");
  const second = exportSession({ ...snapshot, surfaces: [surface("a", ["x", "z"]), b] }, "json");
  expect(first).toBe(second);
  expect(JSON.parse(first)).toMatchObject({
    ...snapshot, surfaces: [
      { surfaceId: "a", componentsById: { x: { component: "Text" }, z: { id: "z" } }, dataModel: { x: { value: "x" } } },
      { surfaceId: "b" },
    ],
  });
  expect(Array.from(a.componentsById.keys())).toEqual(["z", "x"]);
});

test("Markdown keeps user content inert and omits private reasoning and attachment URLs", () => {
  const md = exportSession(snapshot, "markdown");
  expect(md).toBe(exportSession(snapshot, "markdown"));
  expect(md).toContain("## User");
  expect(md).toContain("note");
  expect(md).toContain("Heading");
  expect(md).toContain("Failure");
  expect(md).not.toMatch(/<script|<b>|\]\(|\n# Heading|file:\/\/|internal/);
});

test("exports fail closed when messages belong to another session", () => {
  expect(() => exportSession({ ...snapshot, session: { ...snapshot.session, id: "other" } }, "json")).toThrow();
});

test("Markdown skips private-only messages and JSON rejects ambiguous surface IDs", () => {
  const messages = snapshot.messages.map(message => ({
    ...message, parts: message.parts.filter(part => part.type === "reasoning"),
  }));
  expect(exportSession({ ...snapshot, messages }, "markdown")).not.toContain("## User");
  const surfaces = [surface("a", ["x"]), surface("a", ["y"])];
  expect(() => exportSession({ ...snapshot, surfaces }, "json")).toThrow(/surface/i);
});
