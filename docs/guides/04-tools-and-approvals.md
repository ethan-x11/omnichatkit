# Tools and approvals

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Register browser-executable tools with JSON Schema or Standard Schema validation, gate sensitive actions behind Human-in-the-Loop (HITL) approvals, and customize how tool calls render.

## Contents

- [Run tools and ask for approval](#run-tools-and-ask-for-approval)
- [Show tool calls in the chat](#show-tool-calls-in-the-chat)
- [Replace the view of a tool](#replace-the-view-of-a-tool)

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

`ChatManager` automatically displays pending approvals above the composer. Each one shows a readable title, the exact tool name and every argument. If you build a custom layout without `ChatManager`, mount [`HITLInterruptBar`](10-chat-components.md#hitlinterruptbar) directly.

Tools that run on your server stream into the conversation alongside their arguments and results. Send a result for each server tool call; without one, the call keeps its spinner.

## Show tool calls in the chat

Each tool call is one line with an icon, a readable name, the time it took and its status. Calls that follow each other form a list under an **Activity** header:

- The list is open while the agent works and folds to its header when the reply is complete. It stays open if someone uses it or has scrolled up to read.
- A failed call shows its error and keeps the list open. So does a result that contains an A2UI surface.
- Selecting a line opens the exact tool name, the arguments and the result.

Names come from the tool: `get_weather_data` reads "Get weather data", and `mcp__github__create_issue` reads "Create issue" with "github" beside it. Use `toolCallConfig` to set your own titles and icons, or to change how the list behaves:

```tsx
import { OmniChat, type ToolCallCustomizationConfig } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const toolCallConfig: ToolCallCustomizationConfig = {
  tools: {
    lookupTrain: { title: ({ args }) => `Trains to ${String(args.city)}`, icon: "🚆" },
    "calendar:*": { icon: "📅" },
  },
  defaults: { activity: "open" },
};

export function ChatWithToolTitles() {
  return <OmniChat transport={transport} toolCallConfig={toolCallConfig} />;
}
```

A key in `tools` can be an exact tool name, a namespace prefix such as `calendar:*`, or `*` for all other tools. A `title` function runs once the arguments are complete. Approvals use the same titles and icons, and always show the exact tool name as well.

| `defaults` | Default | Effect |
| --- | --- | --- |
| `activity` | `"auto"` | `"open"` never folds the list. `"closed"` keeps it folded until someone opens it |
| `defaultExpanded` | `false` | `true` opens the details of every call, and keeps the list open unless you set `activity` |
| `showRawArguments` | `true` | `false` leaves out the arguments |
| `showExecutionDuration` | `true` | `false` leaves out the times |
| `maxPreviewBytes` | `32768` | Longer arguments show a shortened preview first |

Hide tool calls with `showToolCalls={false}`. Client tools, approvals and A2UI surfaces from tool results continue to work.

The details show each result in a view that fits it:

| Result | Shown as |
| --- | --- |
| A list of flat objects with the same fields | Table |
| `{ "kind": "diff", "diff": "…" }` | Diff |
| Any other list or object | Collapsible JSON tree |
| Other text | Text with basic Markdown formatting |

AG-UI sends every result as a string, so the details also read JSON lists and objects from strings. A string stays text if it holds a number that JavaScript would round, such as a 19-digit ID, so send long IDs as strings to get a table. To show A2UI messages from a result as a surface, set the [`a2ui` prop](05-a2ui-surfaces.md#display-a-tool-result-as-a2ui).

## Replace the view of a tool

To draw a tool yourself, register a renderer by tool name with `toolRenderers`. It shows in full outside the list and never folds. `toolCallConfig` also accepts `renderers`, a `renderToolCall` function for every tool, and `slots` that replace single parts of the standard view. See [`ToolCallContainer`](10-chat-components.md#toolcallcontainer).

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

Renderer keys follow the same rules as `tools`. A renderer receives your title as `title`, or the exact tool name if you set none. Every custom renderer is isolated inside `ToolCallErrorBoundary`, so if it throws at runtime, the standard tool view renders instead. A renderer receives `output` exactly as the server sent it. With AG-UI that is a string, so call `JSON.parse` on it if your tool returns JSON.

## Related guides

- [React hooks reference](11-hooks.md)
- [A2UI surfaces and catalogs](05-a2ui-surfaces.md)
- [Chat components reference](10-chat-components.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
