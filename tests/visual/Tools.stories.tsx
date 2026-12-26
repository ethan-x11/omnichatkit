import { HITLInterruptBar, OmniChatProvider, ReasoningBlock, ToolCallGroup, ToolCallView, useOmniChat, type OmniChatConfig } from "../../src";
import type { JsonValue, ToolCallRecord } from "../../src/core";
import type { Theme } from "../../src/ui";
import "../../src/styles/tokens.css";
import "../../src/styles/styles.css";

const names = ["agent_router", "get_weather_data", "reserveSeats", "search_customer_orders_by_region"];
const done = (toolName: string, messageId: string, timing = {}): ToolCallRecord => ({ id: messageId + toolName, messageId, toolName,
  args: {}, status: "output-available", output: "Done", durationMs: 1355, ...timing });
const waiting = (toolName: string): ToolCallRecord => ({ id: "w" + toolName, messageId: "w" + toolName, toolName, args: {},
  requiresApproval: true, status: "awaiting-approval" });
const config: OmniChatConfig = { transport: { protocol: "custom", async *send() { yield await Promise.resolve({ type: "run-finished" as const }); } } };

/** Tool rows at the widths of a chat bubble beside a pane, on a phone and on a desktop. */
function Rows() {
  return <OmniChatProvider config={config}>{[240, 276, 340, 640].map(width => <section key={width} data-width={width} style={{ width }}>
    <ToolCallGroup calls={[...names.map(name => done(name, name)), ...names.map(waiting)]} />
    <ToolCallGroup calls={names.map(name => done(name, "group", { startedAtMs: 0 }))} active />
  </section>)}</OmniChatProvider>;
}

export default {
  title: "Chat/Tools",
  args: { theme: "light" },
  argTypes: { theme: { control: "select", options: ["light", "dark", "high-contrast"] } },
};

export const Names = { render: Rows };

const call = (toolName: string, state: object, args: Record<string, JsonValue> = {}) =>
  ({ id: toolName, messageId: "reply", toolName, args, ...state }) as ToolCallRecord;
const output = (value: JsonValue, startedAtMs: number, durationMs: number) =>
  ({ status: "output-available", output: value, startedAtMs, durationMs });

const trains = call("mcp__rail__search_trains", output([{ train: "Express", fare: 24 }, { train: "Local", fare: 18 }], 5, 110), { to: "Bay Point" });
const steps = [
  call("read_workflow", output("Ready", 0, 5)), trains,
  call("update_node", { status: "output-error", startedAtMs: 115, durationMs: 36, error: { code: "LOCKED", message: "The node is locked.", recoverable: true } }),
  call("send_email", { status: "denied", reason: "Not now" }),
  call("reserveSeats", { status: "awaiting-approval" }),
  call("agent_router", { status: "executing", startedAtMs: 160 }),
];
const thought = { type: "reasoning" as const, id: "thought", text: "The morning trains are direct.", startedAtMs: 0 };

/** Requests an approval as an agent does, because the card reads it from the chat's state. */
const review = { train: "RE 7", seats: 2, window: true, note: "Near the door,\nplease", code: "0042", stops: [{ city: "Harbour" }] };
function Review() {
  const { store } = useOmniChat();
  if (!store.getState().activeSessionId) {
    store.dispatch({ type: "session/upsert", session: { id: "chat", title: "Trip", modelId: null, tags: [], pinned: false, archived: false,
      createdAtMs: 1, updatedAtMs: 1, modelParameters: {} } });
    store.dispatch({ type: "session/select", sessionId: "chat" });
    store.dispatch({ type: "message/append", message: { id: "reply", sessionId: "chat", role: "assistant", parts: [], parentId: null, createdAtMs: 1 } });
    store.dispatch({ type: "tool/start", messageId: "reply", toolCallId: "seats", toolName: "mcp__rail__reserve_seats", requiresApproval: true });
    store.dispatch({ type: "tool/transition", toolCallId: "seats", event: { type: "input-end", input: review } });
    store.dispatch({ type: "tool/transition", toolCallId: "seats", event: { type: "request-approval", atMs: 1 } });
  }
  return <HITLInterruptBar />;
}

/** Every state of the list, and the lines that share its look. */
export const Activity = { render: ({ theme }: { theme: Theme }) => <OmniChatProvider config={{ ...config, theme }}>
  <main style={{ display: "flex", flexWrap: "wrap", gap: 32, padding: 24, background: "var(--oc-bg)" }}>
    {[240, 340, 640].map(width => <section key={width} data-width={width} style={{ width, display: "grid", gap: 16, alignContent: "start" }}>
      <div><ReasoningBlock part={{ ...thought, status: "thinking", durationMs: null }} />
        <ReasoningBlock part={{ ...thought, status: "complete", durationMs: 4000 }} />
        <ToolCallGroup calls={steps} /></div>
      <ToolCallGroup calls={steps.slice(0, 2)} />
      <ToolCallGroup calls={[trains]} />
      <ToolCallView call={trains} />
      <Review />
    </section>)}
  </main>
</OmniChatProvider> };
