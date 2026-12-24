# OmniChatKit

OmniChatKit is a React library for building AI chat. Use the complete `OmniChat` interface, or compose your own from its provider, components, hooks and store. It connects to agents over AG-UI, A2A, MCP or plain chat endpoints, and renders A2UI v1.0 interfaces that an agent sends.

- [Install](#install)
- [Add a chat](#add-a-chat)
- [Compose your own chat](#compose-your-own-chat)
- [Render A2UI](#render-a2ui)
- [Keep credentials on the server](#keep-credentials-on-the-server)
- [Package entry points](#package-entry-points)
- [Component reference and guides](docs/README.md)

## Install

OmniChatKit requires React and React DOM `^19.2.0` in your app.

```sh
npm install omnichatkit react react-dom
```

Import the stylesheet once, for example in your root layout. The styles apply only inside OmniChatKit components.

```ts
import "omnichatkit/styles.css";
```

## Add a chat

`OmniChat` needs a transport. This one sends each turn to an AG-UI endpoint in your app.

```tsx
"use client";

import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function Chat() {
  return <OmniChat transport={transport} title="Travel guide" />;
}
```

The endpoint receives a POST request with a JSON body that contains `threadId`, `runId`, `messages`, `tools`, `state`, `context` and `forwardedProps`. It must answer with a `text/event-stream` of AG-UI events and finish with `RUN_FINISHED`, or `RUN_ERROR` if the run fails.

This route is enough to try the component. Replace the fixed reply with your agent.

```ts
// app/api/chat/route.ts
export async function POST(request: Request) {
  const { threadId, runId } = await request.json();
  const events = [
    { type: "RUN_STARTED", threadId, runId },
    { type: "TEXT_MESSAGE_START", messageId: "reply", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "reply", delta: "The next train leaves " },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "reply", delta: "from **platform 6**." },
    { type: "TEXT_MESSAGE_END", messageId: "reply" },
    { type: "RUN_FINISHED", threadId, runId },
  ];
  const body = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
  });
}
```

If your backend does not speak AG-UI, choose [another adapter](docs/README.md#adapters).

## Compose your own chat

Use `OmniChatProvider` when your app controls the layout. Each provider owns one isolated chat.

```tsx
"use client";

import { ChatManager, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatPanel() {
  return (
    <OmniChatProvider config={{ transport }}>
      <h2>Ask about your trip</h2>
      <ChatManager />
    </OmniChatProvider>
  );
}
```

For a headless chat, keep the provider and read its state with hooks. You can also create the store yourself and share it with code outside React.

```tsx
"use client";

import { ChatManager, OmniChatProvider, useChatStore } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createOmniChatStore } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const store = createOmniChatStore({ instanceId: "trip-chat" });

function Status() {
  const status = useChatStore(state => state.stream.status);
  const count = useChatStore(state => Object.keys(state.messagesById).length);
  return <p>{count} messages, {status}</p>;
}

export function ChatWithStatus() {
  return (
    <OmniChatProvider config={{ transport }} store={store}>
      <Status />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

## Render A2UI

An agent can send an A2UI v1.0 surface with its reply. Over AG-UI, put the message in a `CUSTOM` event named `a2ui`. `OmniChat` and `ChatManager` render it in the conversation without further setup.

```json
{
  "type": "CUSTOM",
  "name": "a2ui",
  "value": {
    "version": "1.0",
    "createSurface": {
      "surfaceId": "boarding",
      "components": [
        { "id": "root", "component": "Card", "child": "details" },
        { "id": "details", "component": "Column", "children": ["platform", "confirm"] },
        { "id": "platform", "component": "Text", "text": "## Platform 6" },
        {
          "id": "confirm",
          "component": "Button",
          "child": "confirmLabel",
          "variant": "primary",
          "action": { "event": { "name": "confirmSeat" } }
        },
        { "id": "confirmLabel", "component": "Text", "text": "Confirm seat" }
      ]
    }
  }
}
```

If your agent returns the surface as a tool result, name the tool with the optional `a2ui` prop. `identifier` selects a field in the result by name or JSON Pointer.

```tsx
"use client";

import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function TrainChat() {
  return <OmniChat transport={transport} a2ui={{ toolName: "lookupTrain", identifier: "/display/ui" }} />;
}
```

To let agents use your own components, register a custom catalog next to the built-in Basic Catalog.

```tsx
"use client";

import { OmniChat } from "omnichatkit";
import { defineCatalog } from "omnichatkit/a2ui";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

const travel = defineCatalog({
  catalogId: "https://example.com/catalogs/travel",
  schema: {
    components: {
      FlightBadge: {
        type: "object",
        properties: { component: { const: "FlightBadge" }, flight: { type: "string" } },
        required: ["component", "flight"],
      },
    },
  },
  components: { FlightBadge: item => <strong>{String(item.flight)}</strong> },
});

export function TravelChat() {
  return <OmniChat transport={transport} a2uiCatalogs={[travel]} />;
}
```

The agent selects it with `"@catalogId": "https://example.com/catalogs/travel"` on a component, or with `catalogId` on the whole surface.

## Keep credentials on the server

Anything passed to a transport in the browser is public. If your agent needs an API key, mount the proxy from `omnichatkit/server` and add the key there. This example is for the Next.js App Router. The handler takes a standard `Request` and returns a `Response`, so it also works in other server frameworks.

```ts
// app/api/[...path]/route.ts
import { createOmniChatHandler } from "omnichatkit/server";

const handler = createOmniChatHandler({
  basePath: "/api",
  backendUrl: process.env.AGENT_URL,
  resolveUpstream: () => ({
    headers: { Authorization: `Bearer ${process.env.AGENT_API_KEY ?? ""}` },
  }),
});

export { handler as GET, handler as POST, handler as OPTIONS };
```

A request to `/api/chat` goes to `AGENT_URL` plus `/chat`. By default the proxy only accepts same-origin browser requests. It does not sign users in, so add `authenticate` and `rateLimit` before you expose it. See [server configuration](docs/README.md#server-configuration).

## Package entry points

| Import | Contents |
| --- | --- |
| `omnichatkit` | `OmniChat`, `OmniChatProvider`, chat components and hooks |
| `omnichatkit/adapters/ag-ui` | AG-UI transport |
| `omnichatkit/adapters/a2a` | A2A v1.0 transport |
| `omnichatkit/adapters/mcp` | MCP transport |
| `omnichatkit/adapters/classic` | Transport for AI SDK and custom JSON or SSE endpoints |
| `omnichatkit/core` | Store, sessions and model helpers without React |
| `omnichatkit/a2ui` | A2UI v1.0 processor, catalogs and validators |
| `omnichatkit/a2ui/catalog-basic` | The 18 Basic Catalog components |
| `omnichatkit/ui` | Buttons, fields, overlays and other UI primitives |
| `omnichatkit/motion` | Motion provider and animated chat primitives |
| `omnichatkit/server` | Server proxy, macros and inference parsing |
| `omnichatkit/styles.css` | Compiled styles |
| `omnichatkit/tokens.css` | Design tokens for Tailwind CSS v4 apps |

## Learn more

The [component reference and guides](docs/README.md) cover every component, layouts, sessions, models, attachments, voice input, tools, approvals, theming and troubleshooting.

OmniChatKit is available under the [Apache-2.0 license](LICENSE).
