import { OmniChatProvider, ToolCallGroup, type OmniChatConfig } from "../../src";
import type { ToolCallRecord } from "../../src/core";
import "../../src/styles/tokens.css";
import "../../src/styles/styles.css";

const names = ["agent_router", "get_weather_data", "reserveSeats", "search_customer_orders_by_region"];
const done = (toolName: string, messageId: string, timing = {}): ToolCallRecord => ({ id: messageId + toolName, messageId, toolName,
  args: {}, status: "output-available", output: "Done", durationMs: 1355, ...timing });
const waiting = (toolName: string): ToolCallRecord => ({ id: "w" + toolName, messageId: "w" + toolName, toolName, args: {},
  requiresApproval: true, status: "awaiting-approval" });
const config: OmniChatConfig = { transport: { protocol: "custom", async *send() { yield await Promise.resolve({ type: "run-finished" as const }); } } };
const closed = { defaults: { defaultExpanded: false } };

/** Tool rows at the widths of a chat bubble beside a pane, on a phone and on a desktop. */
function Rows() {
  return <OmniChatProvider config={config}>{[240, 276, 340, 640].map(width => <section key={width} data-width={width} style={{ width }}>
    <ToolCallGroup calls={[...names.map(name => done(name, name)), ...names.map(waiting)]} config={closed} />
    <ToolCallGroup calls={names.map(name => done(name, "group", { startedAtMs: 0 }))} config={closed} />
  </section>)}</OmniChatProvider>;
}

export default { title: "Chat/Tools" };

export const Names = { render: Rows };
