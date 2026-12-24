# OmniChatKit V1

OmniChatKit is a React chat library. Start with `OmniChat` for a complete interface, or compose your own layout with `OmniChatProvider` and `ChatManager`.

## Install V1

Use React and React DOM `^19.2.0` in your host app. Once V1 is available in your npm registry, install it in the app.

```sh
npm install omnichatkit@1
```

For the local Next.js preview, run `pnpm link:preview` from the library root. This builds V1 and links it into the preview through yalc.

## Start a chat

Import the stylesheet once and point the AG-UI adapter at your chat endpoint.

```tsx
"use client";

import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function Chat() {
  return <OmniChat transport={transport} />;
}
```

The host app supplies `/api/chat`. It receives a POST request and returns AG-UI events in a `text/event-stream` response. Keep provider credentials on the server.

## Use your own layout

Use the same transport in a provider when the host app controls the page layout. Each provider owns an isolated chat store by default.

```tsx
"use client";

import { ChatManager, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatPanel() {
  return (
    <OmniChatProvider config={{ transport }}>
      <ChatManager />
    </OmniChatProvider>
  );
}
```

## Display a tool result as A2UI

Pass the optional `a2ui` prop to `ChatManager` or `OmniChat`. The example selects a nested field from the result of `lookupTrain`.

```tsx
<ChatManager a2ui={{ toolName: "lookupTrain", identifier: "/display/ui" }} />
```

The tool can return this JSON object. For AG-UI, send its JSON string in `TOOL_CALL_RESULT.content` with the same `toolCallId` used in `TOOL_CALL_START`, after `TOOL_CALL_END`.

```json
{
  "platform": 6,
  "display": {
    "ui": {
      "version": "1.0",
      "createSurface": {
        "surfaceId": "trip",
        "components": [{ "id": "root", "component": "Text", "text": "Platform 6" }]
      }
    }
  }
}
```

- `toolName` matches exactly, including case. Omitting it disables lookup. Native A2UI events continue to work.
- Omit `identifier` to use the entire result. Use `"ui"` for a top-level field or a JSON Pointer such as `"/items/0/ui"` for nested data. Use `~1` for a slash and `~0` for a tilde inside a pointer segment.
- The selected value can be a V1 envelope, an ordered array of envelopes, or their JSON string. Missing fields and malformed or schema-invalid payloads produce no surface. The original tool output is preserved.
- The setting also works with normalized `output-available` tool events and registered client tools. Hiding tool activity with `showToolCalls={false}` leaves the surface visible. Send each surface creation once and use updates for subsequent changes.

## Expand server macros

Create one `MacroExpander` per authenticated tenant and chat session. Keep that instance across turns, process turns in order and release it when the session ends. The host owns session storage and expiry.

```ts
import type { Catalog, Component } from "omnichatkit/a2ui";
import { MacroExpander } from "omnichatkit/server";

export function createTicketSession(catalog: Catalog) {
  const expander = new MacroExpander([{
    name: "Ticket",
    catalogId: catalog.catalogId,
    properties: { city: { type: "string" } },
    required: ["city"],
    validate: call => typeof call.city === "string",
    expand: ({ id, city }): Component[] => [
      { id: id + "_city", component: "Text", text: String(city) },
      { id, component: "Card", child: id + "_city" },
    ],
  }]);
  return { expander, inferenceCatalog: expander.injectSchemas(catalog) };
}
```

Use the returned `inferenceCatalog` in the model prompt. The renderer keeps the original catalog. Supply a `validate` callback for value constraints. The expander checks required fields and the A2UI envelope without compiling arbitrary host schemas at runtime.

For direct integration, call `expander.transformToTransport(message)` or `expander.transformBatch(messages)`. A batch commits its surface changes only after all messages validate. Expansions must be synchronous, preserve the invocation ID, and produce flat components with distinct IDs. Use `@catalogId` on emitted components that belong to a different catalog from the surface default.

For proxy integration, set `macroExpander` on `createOmniChatHandler` to a callback that resolves the session's expander from the verified identity and request. Return `undefined` to bypass expansion. The proxy transforms successful JSON, NDJSON, JSONL and SSE replies, including AG-UI A2UI custom events and Classic `data-a2ui` frames. Each input frame is limited to 2 MiB. A failed expansion errors the stream before emitting that frame.

Run `pnpm build` and `node --test tests/e2e/server/macros.test.mjs` to verify two turns against a local HTTP backend and the renderer.

## Streaming inference

Use `createInferenceFormatAdapter` on the agent server before serializing a reply. It accepts a synchronous or asynchronous iterable of strings or UTF-8 byte chunks. Choose `jsonl` for newline-separated envelopes, `sse` for event data containing those envelopes, or `express` for prose containing `<a2ui>...</a2ui>` blocks. SSE also supports `event: text` and a `[DONE]` terminator.

```ts
import { createInferenceFormatAdapter, type MacroExpander } from "omnichatkit/server";

export function parseReply(
  chunks: AsyncIterable<Uint8Array>,
  session: MacroExpander,
  compileExpress: (dsl: string) => Promise<unknown>,
) {
  return createInferenceFormatAdapter({
    format: "express",
    compileExpress,
    macroExpander: session,
  }).parseStream(chunks);
}
```

The host compiler receives the contents of each complete block. Return one V1 envelope or an array. Consume `{ type: "text", text }` and `{ type: "a2ui", payload }` events in order. The adapter already expands macros when given a session, so only apply expansion once per message. Each input record or Express block is limited to 2 MiB.

To request corrections, pass `retry({ attempt, errors })` and return a replacement envelope or batch. The callback receives one-based attempt numbers and structured validation diagnostics. `maxRetries` accepts 0 through 2 and defaults to 2. Without a callback, invalid JSON or schema failures immediately throw `InferenceValidationError`. Compiler and transport failures propagate directly. The standalone `validateWithRetry(value, options)` helper uses the same rules and returns an array of validated messages.
