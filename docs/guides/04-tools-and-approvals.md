# Tools and approvals

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Register browser-executable tools with JSON Schema or Standard Schema validation, gate sensitive actions behind Human-in-the-Loop (HITL) approvals, and customize how tool calls render.

## Contents

- [Run tools and ask for approval](#run-tools-and-ask-for-approval)

## Run tools and ask for approval

Register a browser tool with [`useToolAction`](11-hooks.md#usetoolaction) inside any component rendered below `OmniChatProvider`. The agent receives the tool's name, description and parameter schema, and the runtime executes it when called. Its output is posted back to the agent automatically in a follow-up request.

Set `requiresApproval` for any operation that spends money, mutates external state, sends data, or cannot be undone. Before execution, the user can approve the call, edit its arguments (validated against the tool's schema), or reject it with a reason.

```tsx
import { ChatManager, OmniChatProvider, useToolAction } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

function BookingTool() {
  useToolAction({
    name: "reserveSeats",
    description: "Reserve one to four seats on a train",
    requiresApproval: true,
    parameters: {
      type: "object",
      properties: { seats: { type: "integer", minimum: 1, maximum: 4 } },
      required: ["seats"],
      additionalProperties: false,
    },
    execute: ({ seats }) => ({ status: "reserved", seats: seats ?? 0 }),
  });
  return null;
}

export function BookingChat() {
  return (
    <OmniChatProvider config={{ transport }}>
      <BookingTool />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

`ChatManager` automatically displays pending approvals above the composer. If you build a custom layout without `ChatManager`, mount [`HITLInterruptBar`](10-chat-components.md#hitlinterruptbar) directly.

Tools that run on your server stream into the conversation alongside their arguments and results. Send a result for each server tool call; without one, the call stays in the "Running" state.

The tool card picks a view that fits the result:

| Result | Shown as |
| --- | --- |
| A list of flat objects with the same fields | Table |
| `{ "kind": "diff", "diff": "…" }` | Diff |
| Any other list or object | Collapsible JSON tree |
| Other text | Text with basic Markdown formatting |

AG-UI sends every result as a string, so the card also reads JSON lists and objects from strings. A string stays text if it holds a number that JavaScript would round, such as a 19-digit ID, so send long IDs as strings to get a table. To show A2UI messages from a result as a surface, set the [`a2ui` prop](05-a2ui-surfaces.md#display-a-tool-result-as-a2ui).

Hide tool call cards with `showToolCalls={false}`—client tools, approvals and A2UI tool-result surfaces continue to operate normally. To replace the visual presentation of specific tools, register renderers by tool name with `toolRenderers` (or use `toolCallConfig` on [`ToolCallContainer`](10-chat-components.md#toolcallcontainer) for full 4-level customization including slot overrides and `renderToolCall`).

```tsx
import { OmniChat, type ToolRendererRegistry } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const toolRenderers: ToolRendererRegistry = {
  lookupTrain: ({ args, status }) => (
    <p>{status === "output-available" ? "Found trains to" : "Searching trains to"} {String(args?.city ?? "your city")}</p>
  ),
};

export function ChatWithToolRenderer() {
  return <OmniChat transport={transport} toolRenderers={toolRenderers} />;
}
```

A renderer key can be an exact tool name, a namespace prefix such as `calendar:*`, or `*` as a fallback for all other tools. Every custom renderer is isolated inside `ToolCallErrorBoundary`, so if it throws at runtime, the standard tool view renders instead. A renderer receives `output` exactly as the server sent it. With AG-UI that is a string, so call `JSON.parse` on it if your tool returns JSON.

## Related guides

- [React hooks reference](11-hooks.md)
- [A2UI surfaces and catalogs](05-a2ui-surfaces.md)
- [Chat components reference](10-chat-components.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
