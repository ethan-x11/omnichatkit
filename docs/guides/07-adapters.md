# Transport adapters

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Connect OmniChatKit to [AG-UI](https://docs.ag-ui.com/), A2A v1.0, MCP, Vercel AI SDK / custom Classic endpoints, or implement your own `TransportAdapter`. Every adapter subpath is framework-agnostic with zero React or DOM imports.

## Contents

- [Adapters](#adapters)
  - [AG-UI](#ag-ui)
  - [A2A](#a2a)
  - [MCP](#mcp)
  - [Classic](#classic)
  - [Custom transport](#custom-transport)

## Adapters

Every built-in adapter factory returns a `TransportAdapter` and shares these common HTTP options:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | Required | Endpoint for each request |
| `headers` | `Record<string, string>` | None | Extra request headers. Do not put secrets here |
| `fetch` | Fetch-compatible function | Global `fetch` | Custom request function |
| `timeoutMs` | `number` | `30000` | Longest wait for the headers or the next chunk |
| `maxFrameBytes` | `number` | `1048576` | Largest event or response |

### AG-UI

Use `createAGUIAdapter` from `omnichatkit/adapters/ag-ui`. The [AG-UI documentation](https://docs.ag-ui.com/) describes the protocol itself.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `envelopeUrl` | `string` | `url` | Receives A2UI actions and function replies as `{ envelope, metadata }` |

Each turn sends a JSON `POST` body containing `threadId`, `runId`, `messages`, `state`, `tools`, `context` and `forwardedProps`. The endpoint returns an SSE `text/event-stream` response:

| Event | Result |
| --- | --- |
| `RUN_STARTED`, `RUN_FINISHED` | Start and end of the run. A stream must end with `RUN_FINISHED` or `RUN_ERROR` |
| `RUN_ERROR` | Shows `message` as an error |
| `TEXT_MESSAGE_CONTENT` | Adds `delta` to the reply |
| `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END` | A tool call and its streamed arguments |
| `TOOL_CALL_RESULT` | Result of a server tool, as a string in `content`. Send it after `TOOL_CALL_END`, in the same run. [JSON shows as a table or tree](04-tools-and-approvals.md#run-tools-and-ask-for-approval) |
| `STATE_DELTA` | Sent to middleware as a `state-delta` event |
| `CUSTOM` with `name: "a2ui"` | One A2UI message, or an array of them, in `value` |

Other AG-UI event types are ignored.

### A2A

Use `createA2AAdapter` from `omnichatkit/adapters/a2a` with an A2A v1.0 JSON-RPC endpoint. The adapter negotiates the A2UI v1.0 A2A extension (`https://a2ui.org/a2a-extension/a2ui/v1.0`) via `X-A2A-Extensions` and exchanges `application/a2ui+json` data parts.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `streaming` | `boolean` | `true` | `false` uses `SendMessage` instead of `SendStreamingMessage` |
| `rendererCapabilities` | A2UI renderer capabilities | Basic Catalog only | Catalogs announced to the agent |
| `includeInlineCatalogs` | `boolean` | `false` | Includes catalog definitions in the metadata |
| `sendDataModel` | `boolean` | `false` | Includes data from surfaces that set `sendDataModel` |

```ts
import { createA2AAdapter } from "omnichatkit/adapters/a2a";

export const agent = createA2AAdapter({ url: "/api/a2a", streaming: false });
```

### MCP

Use `createMCPAdapter` from `omnichatkit/adapters/mcp` to connect to an MCP server where each turn invokes one tool.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `toolName` | `string` | Required | Tool to call for each message |
| `argumentsFor` | `(request) => object` | `{ prompt }` | Arguments for the tool. The default sends the last user message |
| `rendererCapabilities` | A2UI renderer capabilities | Basic Catalog only | Catalogs announced to the server |
| `includeInlineCatalogs` | `boolean` | `false` | Includes catalog definitions in the metadata |

```ts
import { createMCPAdapter } from "omnichatkit/adapters/mcp";

export const planner = createMCPAdapter({
  url: "/api/mcp",
  toolName: "plan_trip",
  argumentsFor: ({ messages }) => ({ question: messages.at(-1)?.content ?? "" }),
});
```

- Surfaces can arrive from an `a2ui://` resource referenced in the tool's `_meta` (`org.a2ui/ui` or `ui` fallback) or directly in the tool result.
- The tool names `a2ui_action`, `a2ui_error`, `a2ui_call_function` and `a2ui_function_response` are reserved for surface traffic.
- Call `clearSession(threadId)` when you delete a conversation to clean up server session mappings.

### Classic

Use `createClassicAdapter` from `omnichatkit/adapters/classic` for Vercel AI SDK UI message stream endpoints or your own JSON/SSE REST schema. Without `chatApiSchema`, it speaks the AI SDK UI message stream format.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `chatApiSchema` | `ChatApiSchema` | None | Maps the request and response of a custom endpoint |

| `chatApiSchema` field | Description |
| --- | --- |
| `apiRequestSchema.messagesKey` | Body field for the messages. Defaults to `messages` |
| `apiRequestSchema.userMessageKey` | Body field that receives the last user message |
| `apiRequestSchema.extraBody` | Fixed fields to add |
| `apiRequestSchema.transform` | Changes the finished body |
| `apiResponseSchema.contentPath` | Path to the text, such as `choices[0].delta.content`. Defaults to `content` |
| `apiResponseSchema.transform` | Returns `{ content }` for each response object |

```ts
import { createClassicAdapter } from "omnichatkit/adapters/classic";

export const completions = createClassicAdapter({
  url: "/api/completions",
  chatApiSchema: {
    apiRequestSchema: { userMessageKey: "question", extraBody: { product: "travel" } },
    apiResponseSchema: { contentPath: "reply.text" },
  },
});
```

The same entry point also exports `readJSON(chunks, limit)` and `readSSE(chunks, limit)`, which parse a byte stream while enforcing a maximum byte limit.

### Custom transport

Any object implementing `protocol` and `send` satisfies `TransportAdapter`. `send` yields `NormalizedStreamEvent` records and must conclude with `run-finished` or an `error` event.

```tsx
import { OmniChat, type TransportAdapter } from "omnichatkit";

const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ messages }) {
    yield { type: "reasoning-delta", delta: "Checking the timetable." };
    yield { type: "text-delta", partId: "reply", delta: `Messages received: ${messages.length}.` };
    yield { type: "run-finished" };
  },
};

export function LocalChat() {
  return <OmniChat transport={transport} title="Local demo" />;
}
```

Implement optional `sendProtocolEnvelope` to handle outbound A2UI actions and function responses, and `negotiateCapabilities` to reconcile catalog and tool capabilities when switching models.

## Related guides

- [Getting started](01-getting-started.md)
- [Server proxy, macros and inference](08-server-and-macros.md)
- [A2UI surfaces and catalogs](05-a2ui-surfaces.md)
- [Troubleshooting](09-troubleshooting.md)
