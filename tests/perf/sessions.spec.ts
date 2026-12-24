import { expect, test } from "@playwright/test";
import { createOmniChatStore, type SessionSnapshot } from "../../src/core";

const messagesPerSession = 20;
const bodyBytes = 4096;

// Regenerate cold bodies instead of keeping a second copy in the test harness.
function snapshot(id: string): SessionSnapshot {
  return {
    session: { id, title: id, pinned: false, archived: false, tags: [], createdAtMs: 0,
      updatedAtMs: 0, modelId: null, modelParameters: {} },
    messages: Array.from({ length: messagesPerSession }, (_, index) => ({
      id: id + "-" + String(index), sessionId: id, parentId: index ? id + "-" + String(index - 1) : null,
      role: index % 2 ? "assistant" : "user", createdAtMs: index,
      parts: [{ type: "text", id: "body", isStreaming: false,
        text: (id + "-" + String(index)).padEnd(bodyBytes, ".") }],
    })),
  };
}

test("only the five most recently selected sessions retain message bodies", async () => {
  const loads: string[] = [];
  const store = createOmniChatStore({
    instanceId: "lru",
    rehydrate(id) {
      loads.push(id);
      return Promise.resolve(snapshot(id));
    },
  });
  const recent = new Set<string>();
  function verify(id: string) {
    recent.delete(id);
    recent.add(id);
    if (recent.size > 5) {
      const oldest = recent.values().next();
      if (!oldest.done) recent.delete(oldest.value);
    }
    const state = store.getState();
    expect(state.activeSessionId).toBe(id);
    expect(state.hydratedSessionIds).toEqual(Array.from(recent).reverse());
    const messages = Object.values(state.messagesById);
    expect(messages).toHaveLength(Object.keys(state.sessionsById).length * messagesPerSession);
    const populated = messages.filter(message => message.parts.length);
    expect(populated).toHaveLength(recent.size * messagesPerSession);
    expect(populated.every(message => {
      const part = message.parts[0];
      return recent.has(message.sessionId) && part?.type === "text" &&
        part.text.length === bodyBytes && part.text.startsWith(message.id + ".");
    })).toBe(true);
  }

  for (let i = 0; i < 40; i++) {
    const id = "chat" + String(i);
    store.dispatch({ type: "session/load", snapshot: snapshot(id) });
    verify(id);
  }
  for (let i = 0; i < 80; i++) {
    // Repeatedly promote one hot entry while cycling through the entire cold set.
    const id = "chat" + String(i % 2 ? 39 : i / 2);
    const expected = loads.length + Number(!recent.has(id));
    await store.selectSession(id);
    expect(loads).toHaveLength(expected);
    verify(id);
  }
  console.log("Session switches", { reloads: loads.length, retainedBodyBytes: recent.size * messagesPerSession * bodyBytes });
});
