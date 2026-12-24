# Getting started

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Install `omnichatkit`, import its scoped stylesheet, understand its subpath entry points and required providers, and render your first streaming or non-streaming chat.

## Contents

- [Before you start](#before-you-start)
  - [Entry points](#entry-points)
  - [Required providers](#required-providers)
- [Start a chat](#start-a-chat)
- [Choose streaming or complete replies](#choose-streaming-or-complete-replies)

## Before you start

Install the package and import its stylesheet once in your app entry point.

```sh
npm install omnichatkit react react-dom
```

```ts
import "omnichatkit/styles.css";
```

- React and React DOM `^19.2.0` are peer dependencies. Node.js 22 or later is required. Tailwind CSS is optional because `omnichatkit/styles.css` ships pre-compiled inside `@layer omnichat`.
- React components run in the browser. In the Next.js App Router, start each client file with `"use client"`. The examples across these guides omit that directive and the stylesheet import for brevity.
- In the examples below, `/api/chat` is a backend route in your app. See the [README quickstart](../../README.md#basic-usage) for a minimal local endpoint that works without an API key.

### Entry points

`omnichatkit` publishes separate entry points so server routes and React Server Components can import core, A2UI, adapter, and server utilities without pulling in React or DOM code.

| Import | Use it for | Reference |
| --- | --- | --- |
| `omnichatkit` | Complete chat, chat parts and hooks | [Chat components](10-chat-components.md#chat-components), [Hooks](11-hooks.md#hooks) |
| `omnichatkit/ui` | UI primitives that match the chat | [UI primitives](12-ui-primitives.md#ui-primitives) |
| `omnichatkit/motion` | Motion provider and animated parts | [Motion components](13-motion.md#motion-components) |
| `omnichatkit/a2ui/catalog-basic` | Basic Catalog components | [A2UI Basic Catalog](14-a2ui-basic-catalog.md#a2ui-basic-catalog) |
| `omnichatkit/a2ui` | A2UI processor, catalogs and validators | [A2UI engine](15-core-and-a2ui-engine.md#a2ui-engine) |
| `omnichatkit/core` | State, sessions and models without React | [Core](15-core-and-a2ui-engine.md#core) |
| `omnichatkit/adapters/*` | Transports | [Adapters](07-adapters.md#adapters) |
| `omnichatkit/server` | Server proxy, macros and inference parsing | [Server configuration](08-server-and-macros.md#server-configuration) |
| `omnichatkit/styles.css` | Compiled styles | [Theming](02-layouts-and-theming.md#theming) |
| `omnichatkit/tokens.css` | Design tokens for Tailwind CSS v4 | [Theming](02-layouts-and-theming.md#theming) |

### Required providers

A component that needs a provider throws an error, or renders without styles, when the provider is missing.

| Provider | Supplies | Needed by |
| --- | --- | --- |
| [`ThemeScope`](12-ui-primitives.md#themescope) | Colors, fonts and component styles | Everything that renders |
| [`OmniMotionProvider`](13-motion.md#omnimotionprovider) | Motion preset and reduced motion | [`AutoScroll`](13-motion.md#autoscroll), [`RunningStatus`](13-motion.md#runningstatus) and `useOmniMotion` |
| [`OmniChatProvider`](10-chat-components.md#omnichatprovider) | Chat store, transport, A2UI processor and both providers above | Chat parts and [hooks](11-hooks.md#hooks) |
| [`OmniChat`](10-chat-components.md#omnichat) | All of the above | Nothing. Use it on its own |

## Start a chat

Create the transport outside the component so that a re-render does not replace it and reset active streams.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function Chat() {
  return <OmniChat transport={transport} title="Travel guide" />;
}
```

Users can send, stop, copy, edit and regenerate out of the box. Editing a user message or regenerating an assistant reply creates a sibling branch, and the arrows on the message switch between branches without losing prior responses.

If you need a custom page layout, compose the parts yourself. `OmniChatProvider` owns the conversation state and `ChatManager` renders the message list, pending approvals, and composer.

```tsx
import { ChatManager, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatPanel() {
  return (
    <OmniChatProvider config={{ transport }}>
      <ChatManager />
    </OmniChatProvider>
  );
}
```

## Choose streaming or complete replies

Replies stream token-by-token by default. Set `streaming={false}` to buffer and reveal text and reasoning together once the reply finishes. Tool calls and approvals still appear as they happen. Changing `streaming` applies starting with the next turn.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function CompleteReplyChat() {
  return <OmniChat transport={transport} streaming={false} />;
}
```

The Classic adapter also sends `stream: false` in the request body. The AG-UI, A2A and MCP request shapes do not change.

## Related guides

- [Layouts and theming](02-layouts-and-theming.md)
- [Transport adapters](07-adapters.md)
- [Sessions, models and input](03-sessions-and-models.md)
- [Chat components reference](10-chat-components.md)
