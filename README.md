# OmniChatKit

OmniChatKit is a React library for building AI chat. It gives you a complete chat interface that you can add with one component, and the parts to build your own. It connects to agents over AG-UI, A2A, MCP or plain chat endpoints, and renders interfaces that an agent sends with A2UI v1.0.

- [Overview](#overview)
- [Requirements](#requirements)
- [Install](#install)
- [Basic usage](#basic-usage)
- [Compose your own chat](#compose-your-own-chat)
- [Render A2UI](#render-a2ui)
- [Keep credentials on the server](#keep-credentials-on-the-server)
- [Package entry points](#package-entry-points)
- [Documentation](#documentation)
- [License](#license)

## Overview

| Feature | What you get |
| --- | --- |
| [Layouts](docs/guides.md#choose-a-layout) | Embedded, floating, drawer and sheet chats that adapt to narrow screens |
| [Messages](docs/guides.md#start-a-chat) | Streaming Markdown, reasoning, editing, regenerating and branches |
| [Sessions](docs/guides.md#save-sessions) | A searchable history, saved in memory, through your API or with your own adapter |
| [Models](docs/guides.md#choose-a-model) | A model picker with reasoning and other parameters |
| [Input](docs/guides.md#accept-attachments) | Attachments and [voice input](docs/guides.md#add-voice-input) |
| [Tools](docs/guides.md#run-tools-and-ask-for-approval) | Tools that run in the browser or on your server, with user approval |
| [A2UI](docs/guides.md#render-a2ui-surfaces) | Forms, cards and other surfaces from your agent, with 18 built-in components and [custom catalogs](docs/guides.md#add-a-custom-catalog) |
| [Theming](docs/guides.md#theming) | Light, dark and high-contrast themes, accent colors, CSS variables and [replaceable parts](docs/guides.md#replace-parts-of-the-chat) |
| [Server](docs/guides.md#server-configuration) | A proxy that keeps credentials out of the browser |

You can use it at three levels:

- **`OmniChat`** is the complete interface. Start here.
- **`OmniChatProvider` and the chat components** let you arrange the parts in your own layout.
- **Hooks and the store** let you build your own interface, with or without React.

## Requirements

- React and React DOM `^19.2.0`
- An endpoint that streams replies from your agent
- Node.js 22 or later, if you use `omnichatkit/server` in Node.js

Tailwind CSS is not required.

## Install

```sh
npm install omnichatkit react react-dom
```

Import the stylesheet once, for example in your root layout. The styles apply only inside OmniChatKit components.

```ts
import "omnichatkit/styles.css";
```

## Basic usage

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

The chat fills its container, so give the parent element a height.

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

If your backend does not speak AG-UI, choose [another adapter](docs/guides.md#adapters).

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

You can also [build a headless chat](docs/guides.md#build-a-headless-chat) that uses only the hooks and the store.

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

The guides explain how to [display a tool result as a surface](docs/guides.md#display-a-tool-result-as-a2ui) and [add your own components](docs/guides.md#add-a-custom-catalog).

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

A request to `/api/chat` goes to `AGENT_URL` plus `/chat`. By default the proxy only accepts same-origin browser requests. It does not sign users in, so add `authenticate` and `rateLimit` before you expose it. See [server configuration](docs/guides.md#server-configuration).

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

## Documentation

The [components and guides](docs/guides.md) document has a section with an example for every component.

- [Guides](docs/guides.md#guides) for common tasks, from layouts to [troubleshooting](docs/guides.md#troubleshooting)
- [Chat components](docs/guides.md#chat-components) and [hooks](docs/guides.md#hooks)
- [UI primitives](docs/guides.md#ui-primitives) and [motion components](docs/guides.md#motion-components)
- [A2UI Basic Catalog](docs/guides.md#a2ui-basic-catalog) and [A2UI engine](docs/guides.md#a2ui-engine)

## License

OmniChatKit is available under the [Apache-2.0 license](LICENSE).
