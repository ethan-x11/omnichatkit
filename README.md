# OmniChatKit

OmniChatKit brings AI chat to React apps. Connect a backend to `<OmniChat />` to stream Markdown replies, show tool calls, and let users edit messages or explore alternate answers. Agents can also send interactive cards and forms using A2UI v1.0.

[Install](#install) · [Quickstart](#basic-usage) · [Adapters](#connect-a-backend) · [Customization](#customize-the-chat) · [A2UI](#render-a2ui) · [Server setup](#keep-credentials-on-the-server) · [Reference](#documentation)

| What you want to build | Start with |
| --- | --- |
| A chat panel, floating widget, drawer, or sheet | [`OmniChat`](#basic-usage) |
| A chat with your own header, navigation, and page layout | [`OmniChatProvider` and `ChatManager`](#compose-your-own-chat) |
| A custom interface that uses OmniChatKit for state and streaming | [React hooks or the framework-independent store](docs/guides.md#build-a-headless-chat) |

## Install

OmniChatKit requires Node.js 22 or later. Install it in an app that uses React and React DOM 19.2 or later in the 19.x series.

```sh
npm install omnichatkit@1
```

Import `omnichatkit/styles.css` once in your app. The package includes compiled styles, so Tailwind CSS is optional.

## Basic usage

This Next.js App Router example runs locally without a model or API key. The chat sends each message to `/api/chat`, where a small route returns a fixed reply as AG-UI events.

### 1. Add the chat

Save this component as `app/chat/Chat.tsx`. The default embedded layout fills its parent, so the wrapper sets the height.

```tsx
"use client";

import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function Chat() {
  return (
    <div style={{ height: "min(36rem, 80dvh)" }}>
      <OmniChat transport={transport} title="Travel guide" />
    </div>
  );
}
```

To serve the chat at `/chat`, put `export { Chat as default } from "./Chat";` in `app/chat/page.tsx`. You can also render `<Chat />` on an existing page.

### 2. Add a local endpoint

Create `app/api/chat/route.ts`. The route echoes the thread and run IDs from the request and sends the reply in two text events.

```ts
export async function POST(request: Request) {
  const { threadId, runId } = await request.json();
  const messageId = crypto.randomUUID();
  const events = [
    { type: "RUN_STARTED", threadId, runId },
    { type: "TEXT_MESSAGE_START", messageId, role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId, delta: "The next train leaves " },
    { type: "TEXT_MESSAGE_CONTENT", messageId, delta: "from **platform 6**." },
    { type: "TEXT_MESSAGE_END", messageId },
    { type: "RUN_FINISHED", threadId, runId },
  ];
  const body = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("");
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" },
  });
}
```

### 3. Send a message

Run `npm run dev`, open `/chat`, and ask “Which platform?” You should see the reply below, with the platform in bold.

> The next train leaves from **platform 6**.

If the chat stays busy, check the response in your browser’s Network panel. Each event needs a blank line after it. The stream must end with `RUN_FINISHED` or `RUN_ERROR`.

## Connect a backend

A transport sends messages to your backend and converts its replies into events the UI can render. Pick the adapter that matches your endpoint.

| Backend | Adapter | Import from |
| --- | --- | --- |
| AG-UI over server-sent events | [`createAGUIAdapter`](docs/guides.md#ag-ui) | `omnichatkit/adapters/ag-ui` |
| A2A v1.0 over JSON-RPC | [`createA2AAdapter`](docs/guides.md#a2a) | `omnichatkit/adapters/a2a` |
| An MCP tool that handles each message | [`createMCPAdapter`](docs/guides.md#mcp) | `omnichatkit/adapters/mcp` |
| AI SDK UI messages or a custom JSON or SSE response | [`createClassicAdapter`](docs/guides.md#classic) | `omnichatkit/adapters/classic` |

For AG-UI, set the adapter’s `url` to your endpoint or [proxy requests through your server](#keep-credentials-on-the-server). Each turn sends a JSON `POST` with the message history, thread and run IDs, and any tools, state, context, or model parameters. The endpoint returns `text/event-stream`. If you use a different protocol, you can [implement a custom transport](docs/guides.md#custom-transport).

## Customize the chat

| User action | Configuration |
| --- | --- |
| Open chat from a floating button | [`display="floating"`](docs/guides.md#choose-a-layout) |
| Search and reopen conversations | [`sessionStorage`](docs/guides.md#save-sessions) with memory, an API, or a custom adapter |
| Select a model and adjust thinking | [`modelSelector` and `mapReasoning`](docs/guides.md#choose-a-model) |
| Receive the whole answer at once | [`streaming={false}`](docs/guides.md#choose-streaming-or-complete-replies) |
| Attach files or dictate a message | [`acceptedFileTypes`](docs/guides.md#accept-attachments) and [`voiceInput`](docs/guides.md#add-voice-input) |
| Review a tool call before it runs | [`useToolAction` with `requiresApproval`](docs/guides.md#run-tools-and-ask-for-approval) |

Use [theme tokens](docs/guides.md#theming) for colors and contrast, or [replace individual components](docs/guides.md#replace-parts-of-the-chat) to match your design system.

## Compose your own chat

To place chat inside an existing page, wrap `ChatManager` in `OmniChatProvider`. The provider owns the conversation state. `ChatManager` renders the message list, pending approvals, and composer.

```tsx
"use client";

import { ChatManager, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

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

Each provider creates an isolated store by default. You can also [supply a store and read its state from your own components](docs/guides.md#build-a-headless-chat).

## Render A2UI

An A2UI surface is an interactive part of a reply. For example, a travel agent can show a boarding card with a **Confirm seat** button. Both `OmniChat` and `ChatManager` render the card inline.

To try it, insert this object into the quickstart’s `events` array just before `RUN_FINISHED`. Add a trailing comma and replace `"boarding"` with `runId` so each turn creates a distinct card.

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

The AG-UI adapter sends button actions to the chat URL by default. To handle them separately, add `envelopeUrl: "/api/actions"` beside `url` in the call to `createAGUIAdapter`. Then create `app/api/actions/route.ts`.

```ts
export async function POST(request: Request) {
  const { envelope } = await request.json();
  const action = envelope?.action;
  if (action?.name !== "confirmSeat" || typeof action.surfaceId !== "string") {
    return new Response(null, { status: 400 });
  }

  return Response.json([{
    version: "1.0",
    updateComponents: {
      surfaceId: action.surfaceId,
      components: [
        { id: "details", component: "Column", children: ["platform"] },
        { id: "platform", component: "Text", text: "## Seat confirmed" },
      ],
    },
  }]);
}
```

Send another message and click **Confirm seat**. The card replaces the platform number with **Seat confirmed** and removes the button. This example only updates the UI. In a booking app, confirm the reservation on the server before returning the update.

You can also [render a field from a tool result](docs/guides.md#display-a-tool-result-as-a2ui) or [register a custom catalog](docs/guides.md#add-a-custom-catalog) alongside the 18 built-in components.

## Keep credentials on the server

If your agent requires a private API key, keep the browser pointed at `/api/chat`. Replace the local route in `app/api/chat/route.ts` with the proxy below. Set `AGENT_URL` to the backend’s base URL and `AGENT_API_KEY` to its bearer token in the server environment.

```ts
import { createOmniChatHandler } from "omnichatkit/server";

const { AGENT_URL, AGENT_API_KEY } = process.env;
if (!AGENT_URL || !AGENT_API_KEY) {
  throw new Error("Set AGENT_URL and AGENT_API_KEY on the server.");
}

const handler = createOmniChatHandler({
  basePath: "/api",
  backendUrl: AGENT_URL,
  resolveUpstream: () => ({
    headers: { Authorization: `Bearer ${AGENT_API_KEY}` },
  }),
});

export { handler as POST, handler as OPTIONS };
```

The proxy strips `/api` from the path. With `AGENT_URL=https://agent.example/v1`, a request to `/api/chat` reaches `https://agent.example/v1/chat`. The bearer token authenticates your server to the agent. Configure [user authentication and rate limits](docs/guides.md#server-configuration) before opening the route to users.

## Package entry points

| Import | Contents |
| --- | --- |
| `omnichatkit` | `OmniChat`, `OmniChatProvider`, chat components and hooks |
| [Transport adapters](#connect-a-backend) | Separate imports for AG-UI, A2A, MCP, and Classic |
| `omnichatkit/core` | Store, sessions and model helpers without React |
| `omnichatkit/a2ui` | A2UI v1.0 processor, catalogs and validators |
| `omnichatkit/a2ui/catalog-basic` | The 18 Basic Catalog components |
| `omnichatkit/ui` | Buttons, fields, overlays and other UI primitives |
| `omnichatkit/motion` | Motion provider and animated chat primitives |
| `omnichatkit/server` | Server proxy, macros and inference parsing |
| `omnichatkit/styles.css` | Compiled styles |
| `omnichatkit/tokens.css` | Design tokens for Tailwind CSS v4 apps |

## Documentation

The [developer guide](docs/guides.md) includes a working example for every public component.

- **React** · [Chat components](docs/guides.md#chat-components) · [Hooks](docs/guides.md#hooks) · [UI primitives](docs/guides.md#ui-primitives) · [Motion](docs/guides.md#motion-components)
- **A2UI** · [Surfaces](docs/guides.md#render-a2ui-surfaces) · [Basic Catalog](docs/guides.md#a2ui-basic-catalog) · [Engine](docs/guides.md#a2ui-engine)
- **Integration** · [Adapters](docs/guides.md#adapters) · [Server configuration](docs/guides.md#server-configuration) · [Troubleshooting](docs/guides.md#troubleshooting)

## License

OmniChatKit is available under the [Apache-2.0 license](LICENSE).
