# OmniChatKit

A plug and play React 19 chat for AI agents. One component gives you the chat, saved sessions and interactive A2UI surfaces. Set your title, logo, welcome text and disclaimer with props, or replace any part of the interface.

It is protocol-agnostic and enterprise-ready, featuring streaming Markdown, reasoning blocks, conversation branching, Human-in-the-Loop tool approvals, a complete A2UI v1.0 runtime, OKLCH theming inside `@layer omnichat`, and an Edge-compatible server proxy.

**[Try the live demo](https://omnichatkit.vercel.app)** in your browser.

![Version 1.5.2](https://img.shields.io/badge/version-1.5.2-blue)
![License Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-green)
![Node >= 22](https://img.shields.io/badge/node-%3E%3D22-brightgreen)
![React ^19.2.0](https://img.shields.io/badge/react-%5E19.2.0-61dafb)
![A2UI v1.0](https://img.shields.io/badge/A2UI-v1.0-7c3aed)
![WCAG 2.2 AA](https://img.shields.io/badge/a11y-WCAG%202.2%20AA-0d9488)
![Strict CSP](https://img.shields.io/badge/CSP-zero%20eval-16a34a)

[Features](#features) · [Architecture](#architecture) · [Install](#install) · [Quickstart](#basic-usage) · [Adapters](#connect-a-backend) · [Customization](#customize-the-chat) · [A2UI](#render-a2ui) · [Server proxy](#keep-credentials-on-the-server) · [Entry points](#package-entry-points) · [Documentation](#documentation)

---

## Features


| Capability                     | Highlights                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Plug & Play Branding**       | Title, sub-header, logo, header buttons, welcome text, starter prompts, placeholder, disclaimer, names and avatars as plain props. [See an example](#customize-the-chat)                                                                                                                                             |
| **Streaming & Branching Chat** | 16 ms RAF-coalesced streaming, memoized sanitized GFM Markdown (zero `rehype-raw`), `<think>` & structured reasoning blocks, message edit/regenerate sibling branches, auto-virtualization above 100 messages, file attachments, and optional Web Speech `VoiceInput`                                             |
| **4 Protocol Adapters**        | First-class React-free transports for **AG-UI** (SSE), **A2A v1.0** (`X-A2A-Extensions` + `application/a2ui+json`), **MCP** (`a2ui://` + `_meta["org.a2ui/ui"]`), and **Classic** (Vercel AI SDK UI Stream + declarative `chatApiSchema`), plus custom `TransportAdapter` support                                 |
| **Complete A2UI v1.0 Runtime** | Precompiled CSP-safe standalone Ajv validators (zero runtime `eval`), RFC 6901 reactive `SurfaceDataModel`, all 18 Basic Catalog components, all 15 Basic functions, ReDoS AST regex guard, `defineCatalog()` multi-catalog mixing, and `<A2UICanvas />` (`inline`, `docked`, `modal`, `tabs`)                    |
| **Enterprise Tools & HITL**    | Streaming partial-JSON argument viewer, tool calls as one **Activity** list with your own titles and icons, 4-level custom tool renderer precedence wrapped in `<ToolCallErrorBoundary />`, browser tools via `useToolAction` (Standard Schema / Zod / JSON Schema), and approve / edit-args / reject HITL interrupts with SHA-256 `AuditEvent`s |
| **Scoped OKLCH & Motion**      | 23+ shadcn-style primitives scoped inside `@layer omnichat` & `[data-omnichat-root]` (zero global CSS resets), Light / Dark / High-Contrast OKLCH themes with `{ accentHue, accentChroma }` seed derivation + Culori sRGB fallbacks, and GPU-composited `LazyMotion` springs with `prefers-reduced-motion` parity |
| **Sessions & Model Control**   | Ephemeral `disabled`, in-memory `memory`, and REST `api` session adapters with lazy draft creation, 5-session LRU cache, `Idempotency-Key`, and ETag `412` conflict resolution; dynamic or static model discovery with `mapReasoning`                                                                             |
| **Edge Server Proxy**          | Web Standard Fetch / Hono v4 `createOmniChatHandler` with CORS allowlists, `authenticate` + signed HS256 `X-Identity-Signature`, `rateLimit`, payload/model/A2UI validation, `resolveUpstream` secret isolation, abort-propagating SSE relay, per-session `MacroExpander`, and `createInferenceFormatAdapter`     |

### Choose your integration level


| What you want to build                                              | Start with                                                                                                     |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| A turnkey chat panel, floating widget, drawer, or sheet             | [`OmniChat`](#basic-usage)                                                                                     |
| A chat embedded inside your own header, navigation, and page layout | [`OmniChatProvider` and `ChatManager`](#compose-your-own-chat)                                                 |
| A fully custom UI driven by OmniChatKit state, streaming, and A2UI  | [React hooks or the React-free core store](docs/guides/06-customization-and-headless.md#build-a-headless-chat) |

---

## Architecture

OmniChatKit ships as one multi-entry npm package with strict acyclic layer boundaries and automated React Server Component (`"use client"`) boundary enforcement:

```text
+--------------------------------------------------------------------------------------+
| Host React 19 Application                                                            |
|                                                                                      |
|  Layer 6 (Facade, "use client"):        omnichatkit (<OmniChat />)                   |
|  Layer 5 (Managers, "use client"):      <OmniChatProvider>, <ChatManager>,           |
|                                         <SessionManager>, <ModelSelector>,           |
|                                         <LayoutShell>, <A2UICanvas>, <ToolCall*>     |
|  Layer 4 (Design & Catalog, client):    omnichatkit/ui · omnichatkit/motion          |
|                                         omnichatkit/a2ui/catalog-basic (18 comps)    |
|  Layer 3 (Hooks, "use client"):         useOmniChat, useChatStore, useToolAction,    |
|                                         useHITL, useSessions, useA2UISurface         |
|  ----------------------------------------------------------------------------------  |
|  Layer 2 (Universal / Zero React):      omnichatkit/core (Store, Stream, Sessions)   |
|                                         omnichatkit/adapters/{ag-ui,a2a,mcp,classic} |
|  Layer 1 (Universal / Zero React):      omnichatkit/a2ui (Ajv v1.0, RFC6901, Exprs)  |
+------------------------------------------+-------------------------------------------+
                                           | HTTPS / SSE / NDJSON / JSON-RPC
                                           v
+--------------------------------------------------------------------------------------+
| Sidecar Server Entry (Universal / Edge & Node 22+ Fetch API)                         |
|   omnichatkit/server  ->  createOmniChatHandler · MacroExpander · InferenceAdapter   |
+------------------------------------------+-------------------------------------------+
                                           | Upstream credentials injected server-side
                                           v
                    AG-UI · A2A v1.0 · MCP · Vercel AI SDK · Custom Agents
```

---

## Install

OmniChatKit requires **Node.js 22 or later** and **React / React DOM `^19.2.0`** as peer dependencies.

```sh
npm install omnichatkit@1
```

Or with pnpm:

```sh
pnpm add omnichatkit@1
```

Import the compiled stylesheet once in your app entry point. Because every rule is wrapped inside `@layer omnichat` and scoped to `[data-omnichat-root]`, **Tailwind CSS is optional** and host styles are never mutated.

```ts
import "omnichatkit/styles.css";
```

If your app uses Tailwind CSS v4 and you want to reference OmniChatKit's OKLCH variables as Tailwind theme colors, also import `omnichatkit/tokens.css` after Tailwind. See [Layouts and theming](docs/guides/02-layouts-and-theming.md#theming).

---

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

If the chat stays busy, inspect the response in your browser’s Network panel. Each SSE event requires a blank line after it, and the stream must end with `RUN_FINISHED` or `RUN_ERROR`. See [Troubleshooting](docs/guides/09-troubleshooting.md) if a proxy buffers chunks.

---

## Connect a backend

A transport sends messages to your backend and normalizes replies into a unified stream. Pick the adapter that matches your protocol:


| Backend                                             | Adapter                                                      | Import from                    |
| ----------------------------------------------------- | -------------------------------------------------------------- | -------------------------------- |
| AG-UI over server-sent events                       | [`createAGUIAdapter`](docs/guides/07-adapters.md#ag-ui)      | `omnichatkit/adapters/ag-ui`   |
| A2A v1.0 over JSON-RPC                              | [`createA2AAdapter`](docs/guides/07-adapters.md#a2a)         | `omnichatkit/adapters/a2a`     |
| An MCP tool that handles each message               | [`createMCPAdapter`](docs/guides/07-adapters.md#mcp)         | `omnichatkit/adapters/mcp`     |
| AI SDK UI messages or a custom JSON or SSE response | [`createClassicAdapter`](docs/guides/07-adapters.md#classic) | `omnichatkit/adapters/classic` |

For AG-UI, point `url` at your endpoint or [proxy requests through your server](#keep-credentials-on-the-server). Each turn sends a JSON `POST` with the message history, thread and run IDs, and any tools, state, context, or model parameters. The endpoint returns `text/event-stream`. For proprietary protocols, [implement a custom transport](docs/guides/07-adapters.md#custom-transport).

---

## Customize the chat

Give the chat your brand with props. All of them are optional.

```tsx
"use client";

import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function BrandedChat() {
  return (
    <OmniChat
      transport={transport}
      display="floating"
      title="Rail assistant"
      subtitle="Usually replies in seconds"
      icon={<img src="/logo.svg" alt="" />}
      welcome={{ title: "How can I help you?", description: "Ask about trains, seats or fares." }}
      suggestions={["Find a train", { label: "Book a seat", prompt: "Reserve two seats for tomorrow" }]}
      placeholder="Ask about trains…"
      disclaimer="AI can make mistakes. Check important info."
      assistantName="Rail assistant"
      sessionStorage={{ mode: "memory" }}
    />
  );
}
```

See [Add your brand and text](docs/guides/06-customization-and-headless.md#add-your-brand-and-text) for every option. Turn on more features the same way:


| User action                                               | Configuration                                                                                                                                                                                |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Open chat from a floating button, drawer, or inline sheet | [`display="floating"`](docs/guides/02-layouts-and-theming.md#choose-a-layout)                                                                                                                |
| Search, pin, tag, and reopen conversations                | [`sessionStorage`](docs/guides/03-sessions-and-models.md#save-sessions) (`memory`, `api`, or custom adapter)                                                                                 |
| Bring forms, cards and tool results back with a chat      | [`saveSurfaces`](docs/guides/03-sessions-and-models.md#save-surfaces-and-tool-results)                                                                                                       |
| Select a model and configure reasoning effort             | [`modelSelector` and `mapReasoning`](docs/guides/03-sessions-and-models.md#choose-a-model)                                                                                                   |
| Receive the whole answer at once instead of streaming     | [`streaming={false}`](docs/guides/01-getting-started.md#choose-streaming-or-complete-replies)                                                                                                |
| Attach files or dictate messages                          | [`acceptedFileTypes`](docs/guides/03-sessions-and-models.md#accept-attachments) and [`voiceInput`](docs/guides/03-sessions-and-models.md#add-voice-input)                                    |
| Register client tools and gate actions with HITL approval | [`useToolAction` with `requiresApproval`](docs/guides/04-tools-and-approvals.md#run-tools-and-ask-for-approval)                                                                              |
| Set titles and icons for tool calls                       | [`toolCallConfig`](docs/guides/04-tools-and-approvals.md#show-tool-calls-in-the-chat)                                                                                                        |
| Observe telemetry, audit records, or redact persisted PII | [`middleware` and `telemetry`](docs/guides/06-customization-and-headless.md#observe-and-change-requests) & [`onBeforePersist`](docs/guides/06-customization-and-headless.md#mask-saved-text) |

Use [OKLCH theme tokens and accent seeds](docs/guides/02-layouts-and-theming.md#theming) for colors and contrast, or [replace individual UI slots](docs/guides/06-customization-and-headless.md#replace-parts-of-the-chat) to match your design system.

---

## Compose your own chat

To place the parts of the chat in your own page, wrap them in `OmniChatProvider`. It connects them, saves each reply, and names new chats. Every part is optional.

```tsx
"use client";

import {
  A2UICanvas, ChatManager, OmniChatProvider, SessionControls, SessionManager, useA2UISurfaces, useOmniChat,
} from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import "omnichatkit/styles.css";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

function TripCanvas() {
  const { processor } = useOmniChat();
  const surfaces = useA2UISurfaces();
  return <A2UICanvas mode="tabs" processor={processor} surfaces={surfaces} />;
}

export function TripPlanner() {
  return (
    <OmniChatProvider config={{ transport, sessionStorage, generateTitle: true }}>
      <header style={{ display: "flex", justifyContent: "space-between" }}>
        <h2>Trips</h2>
        <SessionControls />
      </header>
      <div style={{ display: "flex", height: "min(36rem, 80dvh)" }}>
        <SessionManager />
        <ChatManager fill style={{ flex: 2 }} showSurfaces={false} />
        <div style={{ flex: 1, minWidth: 0, overflow: "auto" }}><TripCanvas /></div>
      </div>
    </OmniChatProvider>
  );
}
```

| Part | Shows |
| --- | --- |
| [`SessionControls`](docs/guides/10-chat-components.md#sessioncontrols) | New chat and history icons for your header |
| [`SessionManager`](docs/guides/03-sessions-and-models.md#place-the-session-list-yourself) | The saved chats |
| [`ChatManager`](docs/guides/10-chat-components.md#chatmanager) | Messages, approvals and the message field |
| [`A2UICanvas`](docs/guides/05-a2ui-surfaces.md#render-a2ui-surfaces) | Cards and forms from the agent. `showSurfaces={false}` keeps them out of the conversation |

`ChatManager`, `SessionManager` and `A2UICanvas` take `className` and `style`, and `classNames` for what is inside them. See [Set sizes, borders and classes](docs/guides/02-layouts-and-theming.md#set-sizes-borders-and-classes).

Each provider creates an isolated store by default so multiple chats on one page never collide. You can also [supply an external store and read its state from your own components](docs/guides/06-customization-and-headless.md#build-a-headless-chat).

---

## Render A2UI

An A2UI v1.0 surface is an interactive card, form, or workspace embedded inside a reply. For example, a travel agent can emit a boarding card with a **Confirm seat** button. Both `OmniChat` and `ChatManager` validate and render the surface automatically.

To try it, insert this object into the quickstart’s `events` array just before `RUN_FINISHED`. Add a trailing comma and replace `"boarding"` with `runId` so each turn creates a distinct surface.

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

The AG-UI adapter posts button actions to `url` by default. To route them separately, add `envelopeUrl: "/api/actions"` beside `url` in `createAGUIAdapter`, then add `app/api/actions/route.ts`:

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

Send another message and click **Confirm seat**. The card updates in place to **Seat confirmed** and removes the button. In a real booking app, persist the confirmation on the server before returning the update.

You can also explore all [surface lifecycle operations](docs/guides/05-a2ui-surfaces.md#surface-lifecycle-operations) (inline and blank `createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, and bidirectional function calls), [render a field from a tool result as a surface](docs/guides/05-a2ui-surfaces.md#display-a-tool-result-as-a2ui), [register a custom catalog](docs/guides/05-a2ui-surfaces.md#add-a-custom-catalog) alongside the [18 Basic Catalog components](docs/guides/14-a2ui-basic-catalog.md), or [restrict allowed link and media hosts](docs/guides/05-a2ui-surfaces.md#limit-links-and-media).

---

## Keep credentials on the server

When your agent requires a private API key, keep the browser pointed at `/api/chat` and replace `app/api/chat/route.ts` with `createOmniChatHandler`. Set `AGENT_URL` and `AGENT_API_KEY` in your server environment.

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

The proxy strips `/api` from the incoming path: with `AGENT_URL=https://agent.example/v1`, a request to `/api/chat` forwards to `https://agent.example/v1/chat`, injects the bearer token server-side, and aborts upstream inference immediately if the user disconnects. Configure [authentication, signed tenant headers, rate limits, and server-side macros](docs/guides/08-server-and-macros.md#server-configuration) before exposing the route in production.

---

## Package entry points

Every subpath ships ESM, CommonJS, and TypeScript declarations, enforced by `publint`, `@arethetypeswrong/cli`, `dependency-cruiser`, API Extractor, and `size-limit`:


| Import                           | Runtime boundary        | Gzipped budget | Contents                                                                                       |
| ---------------------------------- | ------------------------- | ---------------- | ------------------------------------------------------------------------------------------------ |
| `omnichatkit`                    | `"use client"`          | `<= 223 KB`    | `<OmniChat />`, `<OmniChatProvider />`, feature managers, tool/HITL views, and React hooks     |
| `omnichatkit/core`               | Universal (RSC / Edge)  | `<= 18 KB`     | Scoped vanilla store, branching reducers, stream router, session adapters, models, telemetry   |
| `omnichatkit/a2ui`               | Universal (RSC / Edge)  | `<= 40 KB`     | Precompiled v1.0 Ajv validators, `A2UIMessageProcessor`, `CatalogRegistry`, `SurfaceDataModel` |
| `omnichatkit/a2ui/catalog-basic` | `"use client"`          | `<= 88 KB`     | `basicCatalog`, `BasicCatalogContext`, and all 18 Basic Catalog React components               |
| `omnichatkit/ui`                 | `"use client"`          | `<= 22 KB`     | `ThemeScope`, 23+ isolated primitives, sanitized lazy `MarkdownView`, and `VoiceInput`         |
| `omnichatkit/motion`             | `"use client"`          | `<= 26 KB`     | `OmniMotionProvider`, `AutoScroll`, `MotionAccordion`, `RunningStatus`, spring tokens          |
| `omnichatkit/server`             | Universal (Edge / Node) | `<= 25 KB`     | `createOmniChatHandler`, `MacroExpander`, `createInferenceFormatAdapter`, `validateWithRetry`  |
| `omnichatkit/adapters/ag-ui`     | Universal (RSC / Edge)  | Tree-shaken    | `createAGUIAdapter` (AG-UI SSE transport)                                                      |
| `omnichatkit/adapters/a2a`       | Universal (RSC / Edge)  | Tree-shaken    | `createA2AAdapter` (A2A v1.0 JSON-RPC + A2UI extension)                                        |
| `omnichatkit/adapters/mcp`       | Universal (RSC / Edge)  | Tree-shaken    | `createMCPAdapter` (MCP tools & `a2ui://` resources)                                           |
| `omnichatkit/adapters/classic`   | Universal (RSC / Edge)  | Tree-shaken    | `createClassicAdapter` (AI SDK UI stream + `chatApiSchema`), `readJSON`, `readSSE`             |
| `omnichatkit/styles.css`         | Stylesheet              | `<= 15 KB`     | Compiled `@layer omnichat` styles, OKLCH themes, and Culori sRGB fallbacks                     |
| `omnichatkit/tokens.css`         | Stylesheet              | Subset         | OKLCH CSS variables and Tailwind CSS v4 `@theme` mappings                                      |

---

## Documentation

Browse the [Documentation Hub](docs/README.md) or jump straight to a guide:

### Workflow guides

- [Getting started](docs/guides/01-getting-started.md) — install, entry points, required providers, basic & non-streaming chat
- [Layouts and theming](docs/guides/02-layouts-and-theming.md) — 6 layout modes, OKLCH themes, accent seeds, CSS tokens, motion presets
- [Sessions, models and input](docs/guides/03-sessions-and-models.md) — session storage & `412` conflicts, model discovery, `mapReasoning`, attachments, voice
- [Tools and approvals](docs/guides/04-tools-and-approvals.md) — `useToolAction`, HITL approvals, server tools, custom tool renderers
- [A2UI surfaces and catalogs](docs/guides/05-a2ui-surfaces.md) — surface lifecycle operations (create, blank create, update, delete), bidirectional functions, tool results, custom catalogs, `urlPolicy`
- [Customization, middleware and headless usage](docs/guides/06-customization-and-headless.md) — headless chat, slot overrides, telemetry, `onBeforePersist` masking
- [Transport adapters](docs/guides/07-adapters.md) — AG-UI, A2A v1.0, MCP, Classic, and custom transports
- [Server proxy, macros and inference](docs/guides/08-server-and-macros.md) — `createOmniChatHandler`, `MacroExpander`, `createInferenceFormatAdapter`
- [Troubleshooting](docs/guides/09-troubleshooting.md) — common fixes for styling, streams, surfaces, tools, and CORS

### Component and API reference

- [Chat components](docs/guides/10-chat-components.md) — all 19 `omnichatkit` components
- [React hooks](docs/guides/11-hooks.md) — all headless hooks and `useToolAction`
- [UI primitives](docs/guides/12-ui-primitives.md) — all 29 `omnichatkit/ui` primitives, `MarkdownView`, and `VoiceInput`
- [Motion components](docs/guides/13-motion.md) — `omnichatkit/motion` components and token helpers
- [A2UI Basic Catalog](docs/guides/14-a2ui-basic-catalog.md) — common fields, 15 Basic functions, and all 18 Basic Catalog components
- [Core and A2UI engine](docs/guides/15-core-and-a2ui-engine.md) — React-free `omnichatkit/a2ui` (27 validators) and `omnichatkit/core` APIs

---

## Security and accessibility

- **Strict CSP compliant:** All A2UI v1.0 validators are precompiled at build time with zero `eval` or `new Function`.
- **Defense-in-depth sanitization:** Raw HTML is disabled in Markdown, links and media enforce scheme allowlists plus optional `urlPolicy`, RFC 6901 JSON Pointers block prototype pollution, and `regex` patterns pass a static ReDoS AST pre-validator in `< 1 ms`.
- **WCAG 2.2 AA verified:** Audited across Light, Dark, and High-Contrast OKLCH themes with focus traps, Escape dismissal, roving `tabindex`, `aria-live` reply announcements, and `prefers-reduced-motion` support.

## License

OmniChatKit is available under the [Apache-2.0 license](LICENSE).
