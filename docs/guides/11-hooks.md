# React hooks reference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Headless React hooks exported from `omnichatkit` for subscribing to scoped store state, managing sessions and model selection, registering client tools, handling HITL approvals, and inspecting A2UI surfaces and catalogs.

## Contents

- [Hooks](#hooks)
  - [useToolAction](#usetoolaction)

## Hooks

Import these hooks from `omnichatkit` and call them inside a component rendered below `OmniChatProvider` (except `useA2UISurface` and `useA2UICatalog`, which also work standalone).

| Hook | Returns |
| --- | --- |
| `useOmniChat()` | `{ store, transport, processor, registry, startStream, wrapStorage, urlPolicy }`. Does not re-render on store changes |
| `useChatStore(selector)` | The selected part of the [chat state](15-core-and-a2ui-engine.md#core). Re-renders when it changes |
| `useSessions()` | `{ sessions, activeSessionId, activeSession, selectSession }` |
| `useModelSelection({ switchPolicy })` | `{ models, activeModel, activeModelId, parameters, negotiating, effective, registry, switchModel, setParameters }` |
| `useToolCalls(messageId?)` | Tool calls of the active session, or of one message. Includes the finished calls of a reopened chat |
| `useToolAction(definition)` | Nothing. Registers a [browser tool](#usetoolaction) |
| `useHITL()` | `{ pendingInterrupts, approve, reject, approveWithEditedArgs }`. Pass the tool call ID |
| `useA2UISurfaces()` | `{ surfaceId, title }[]`: the surfaces of the open chat in order, for [your own canvas](05-a2ui-surfaces.md#render-a2ui-surfaces). Each title is the surface ID |
| `useA2UISurface(processor, surfaceId)` | `{ surface, dataModel }`, or `undefined`. Works without a provider |
| `useA2UICatalog(registry, catalogId?)` | The registered catalog, or `undefined`. Works without a provider |

`OmniChatContext` is the React context behind `useOmniChat`; read it directly when `OmniChatProvider` is optional. `useAGUIAction` is a deprecated alias of `useToolAction`, and `useInterrupts` is an alias of `useHITL`.

```tsx
import { ChatManager, OmniChatProvider, useModelSelection, useSessions, useToolCalls } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

function ChatSummary() {
  const { sessions, activeSession, selectSession } = useSessions();
  const { activeModel } = useModelSelection();
  const calls = useToolCalls();
  return (
    <p>
      {activeSession?.title ?? "New chat"} ({sessions.length} saved, {calls.length} tool calls, {activeModel?.displayName ?? "default model"}){" "}
      <button type="button" onClick={() => { void selectSession(null); }}>New chat</button>
    </p>
  );
}

export function HooksExample() {
  return <OmniChatProvider config={{ transport }}><ChatSummary /><ChatManager /></OmniChatProvider>;
}
```

### useToolAction

Registers a browser-executable tool while the calling component stays mounted.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | Required | Unique tool name |
| `description` | `string` | The name | Tells the model when to use the tool |
| `parameters` | JSON Schema object or Standard Schema | Required | Validates the arguments before the tool runs |
| `inputSchema` | JSON Schema object | From `parameters` | Sent to the agent. Set it when `parameters` is a Standard Schema such as Zod |
| `requiresApproval` | `boolean` | `false` | Waits for the user's decision |
| `execute` | `(args, { signal, sessionId }) => JsonValue \| Promise<JsonValue>` | Required | Runs the tool. Stop work when `signal` aborts |

- JSON Schema validation supports common keywords including `type`, `enum`, `properties`, `required`, `items`, numeric/length limits, `pattern`, and `anyOf`. A tool call fails if the schema uses an unsupported keyword.
- If `execute` throws, the UI shows "Tool execution failed." and sends status `output-error` back to the agent while keeping error details in the browser.
- A single assistant turn can execute up to 16 sequential rounds of browser tool calls.

## Related guides

- [Tools and approvals](04-tools-and-approvals.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
- [Chat components reference](10-chat-components.md)
- [Core and A2UI engine reference](15-core-and-a2ui-engine.md)
