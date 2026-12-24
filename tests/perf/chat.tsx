import { createRoot } from "react-dom/client";
import { ChatManager, OmniChatProvider } from "../../src";
import { createOmniChatStore, type TransportAdapter } from "../../src/core";
import "../../src/styles/tokens.css";
import "../../src/styles/styles.css";

const store = createOmniChatStore({ instanceId: "benchmark" });
const count = location.search === "?history" ? 500 : 2;
store.dispatch({ type: "session/load", snapshot: {
  session: { id: "trip", title: "Coastal rail", pinned: false, archived: false, tags: [],
    createdAtMs: 0, updatedAtMs: 0, modelId: null, modelParameters: {} },
  messages: Array.from({ length: count }, (_, i) => ({
    id: String(i + 1), sessionId: "trip", parentId: i ? String(i) : null,
    createdAtMs: i, role: i % 2 ? "assistant" : "user",
    parts: [{ type: "text", id: "body", isStreaming: false, text: i % 2
      ? `Train ${String(i + 1)} departs from **Central** at 09:15.` + " Change at Harbour for the coast.".repeat(i % 5)
      : `Where does train ${String(i + 1)} depart from?` }],
  })),
} });

const transport: TransportAdapter = {
  protocol: "custom",
  async *send() {
    const start = performance.now();
    performance.mark("stream-start");
    for (let i = 0; i < 500; i++) {
      // Schedule against one clock so timer drift cannot silently reduce the load.
      const wait = start + (i + 1) * 10 - performance.now();
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      const delta = i % 20 === 0 ? "**Train** " : i % 20 === 19 ? "arrives.\n\n" : "next ";
      yield { type: "text-delta", partId: "reply", tokenCount: 1, delta };
    }
    performance.mark("stream-end");
    yield { type: "run-finished" };
  },
};

const main = document.querySelector("main");
if (!main) throw new Error("Missing benchmark container");
createRoot(main).render(
  <OmniChatProvider store={store} config={{ transport }}><ChatManager /></OmniChatProvider>,
);
