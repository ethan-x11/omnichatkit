# OmniChatKit components and guides

This is the detailed guide to `omnichatkit@1`. If you are installing it for the first time, start with the [package README](../README.md).

## Contents

- [Before you start](#before-you-start)
  - [Entry points](#entry-points), [Required providers](#required-providers)
- [Guides](#guides)
  - [Start a chat](#start-a-chat)
  - [Choose a layout](#choose-a-layout)
  - [Save sessions](#save-sessions)
  - [Choose a model](#choose-a-model)
  - [Accept attachments](#accept-attachments)
  - [Add voice input](#add-voice-input)
  - [Choose streaming or complete replies](#choose-streaming-or-complete-replies)
  - [Run tools and ask for approval](#run-tools-and-ask-for-approval)
  - [Render A2UI surfaces](#render-a2ui-surfaces)
  - [Display a tool result as A2UI](#display-a-tool-result-as-a2ui)
  - [Add a custom catalog](#add-a-custom-catalog)
  - [Build a headless chat](#build-a-headless-chat)
  - [Replace parts of the chat](#replace-parts-of-the-chat)
  - [Observe and change requests](#observe-and-change-requests)
  - [Mask saved text](#mask-saved-text)
  - [Limit links and media](#limit-links-and-media)
  - [Theming](#theming)
  - [Adapters](#adapters)
  - [Server configuration](#server-configuration)
  - [Expand server macros](#expand-server-macros)
  - [Parse streaming inference](#parse-streaming-inference)
  - [Troubleshooting](#troubleshooting)
- [Chat components](#chat-components)
  - [OmniChat](#omnichat), [OmniChatProvider](#omnichatprovider), [ChatManager](#chatmanager), [MessageList](#messagelist), [MessageItem](#messageitem), [ReasoningBlock](#reasoningblock), [Composer](#composer), [SessionManager](#sessionmanager), [ModelSelector](#modelselector), [LayoutShell](#layoutshell), [A2UICanvas](#a2uicanvas), [ToolCallView](#toolcallview), [ToolCallContainer](#toolcallcontainer), [ToolCallGroup](#toolcallgroup), [HITLInterruptBar](#hitlinterruptbar), [SurfaceErrorBoundary](#surfaceerrorboundary), [MessageErrorBoundary](#messageerrorboundary), [ToolCallErrorBoundary](#toolcallerrorboundary)
- [Hooks](#hooks)
  - [useToolAction](#usetoolaction)
- [UI primitives](#ui-primitives)
  - [ThemeScope](#themescope), [Button](#button), [Input](#input), [Textarea](#textarea), [Select](#select), [Checkbox](#checkbox), [Switch](#switch), [Slider](#slider), [Card](#card), [Badge](#badge), [Alert](#alert), [Avatar](#avatar), [AvatarImage](#avatarimage), [AvatarFallback](#avatarfallback), [Skeleton](#skeleton), [Separator](#separator), [Toast](#toast), [Dialog](#dialog), [Sheet](#sheet), [Drawer](#drawer), [Popover](#popover), [Tooltip](#tooltip), [DropdownMenu](#dropdownmenu), [Command](#command), [Tabs](#tabs), [Collapsible](#collapsible), [ScrollArea](#scrollarea), [MarkdownView](#markdownview), [VoiceInput](#voiceinput)
- [Motion components](#motion-components)
  - [OmniMotionProvider](#omnimotionprovider), [AutoScroll](#autoscroll), [MotionAccordion](#motionaccordion), [RunningStatus](#runningstatus)
- [A2UI Basic Catalog](#a2ui-basic-catalog)
  - [Common fields](#common-fields), [Basic functions](#basic-functions), [Use a Basic component in React](#use-a-basic-component-in-react), [Style Basic components](#style-basic-components), [BasicCatalogContext](#basiccatalogcontext), [Text](#text-a2ui), [Image](#image-a2ui), [Icon](#icon-a2ui), [Video](#video-a2ui), [AudioPlayer](#audioplayer-a2ui), [Row](#row-a2ui), [Column](#column-a2ui), [List](#list-a2ui), [Card](#card-a2ui), [Tabs](#tabs-a2ui), [Modal](#modal-a2ui), [Divider](#divider-a2ui), [Button](#button-a2ui), [TextField](#textfield-a2ui), [CheckBox](#checkbox-a2ui), [ChoicePicker](#choicepicker-a2ui), [Slider](#slider-a2ui), [DateTimeInput](#datetimeinput-a2ui)
- [A2UI engine](#a2ui-engine)
- [Core](#core)

## Before you start

Install the package and import its stylesheet once.

```sh
npm install omnichatkit react react-dom
```

```ts
import "omnichatkit/styles.css";
```

- React and React DOM `^19.2.0` are peer dependencies. Tailwind CSS is not required.
- The components run in the browser. In the Next.js App Router, start each file that uses them with `"use client"`. The examples below leave that line out.
- The examples also leave out the stylesheet import after this point.
- In the examples, `/api/chat` is an endpoint in your app. The [README](../README.md#basic-usage) has a minimal one.

### Entry points

| Import | Use it for | Reference |
| --- | --- | --- |
| `omnichatkit` | Complete chat, chat parts and hooks | [Chat components](#chat-components), [Hooks](#hooks) |
| `omnichatkit/ui` | UI primitives that match the chat | [UI primitives](#ui-primitives) |
| `omnichatkit/motion` | Motion provider and animated parts | [Motion components](#motion-components) |
| `omnichatkit/a2ui/catalog-basic` | Basic Catalog components | [A2UI Basic Catalog](#a2ui-basic-catalog) |
| `omnichatkit/a2ui` | A2UI processor, catalogs and validators | [A2UI engine](#a2ui-engine) |
| `omnichatkit/core` | State, sessions and models without React | [Core](#core) |
| `omnichatkit/adapters/*` | Transports | [Adapters](#adapters) |
| `omnichatkit/server` | Server proxy, macros and inference parsing | [Server configuration](#server-configuration) |
| `omnichatkit/styles.css` | Compiled styles | [Theming](#theming) |
| `omnichatkit/tokens.css` | Design tokens for Tailwind CSS v4 | [Theming](#theming) |

### Required providers

A component that needs a provider throws an error, or renders without styles, when the provider is missing.

| Provider | Supplies | Needed by |
| --- | --- | --- |
| [`ThemeScope`](#themescope) | Colors, fonts and component styles | Everything that renders |
| [`OmniMotionProvider`](#omnimotionprovider) | Motion preset and reduced motion | [`AutoScroll`](#autoscroll), [`RunningStatus`](#runningstatus) and `useOmniMotion` |
| [`OmniChatProvider`](#omnichatprovider) | Chat store, transport, A2UI processor and both providers above | Chat parts and [hooks](#hooks) |
| [`OmniChat`](#omnichat) | All of the above | Nothing. Use it on its own |

## Guides

### Start a chat

Create the transport outside the component so that a render does not replace it.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function Chat() {
  return <OmniChat transport={transport} title="Travel guide" />;
}
```

Users can send, stop, copy, edit and regenerate. Editing a message or regenerating a reply creates a branch, and the arrows on the message switch between branches.

If you need a different page layout, compose the parts yourself. `OmniChatProvider` owns the chat and `ChatManager` renders the messages and the composer.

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

### Choose a layout

Set `display` on `OmniChat`, or `mode` on [`LayoutShell`](#layoutshell).

| Mode | Behavior |
| --- | --- |
| `embedded` | Default. Fills its container |
| `floating` | Opens from a round button. Becomes a modal on narrow screens |
| `drawer`, `sheet` | Opens a modal panel over the page |
| `inline-drawer`, `inline-sheet` | Shares the row with your content from 768 px. Becomes a modal below that |

`drawer` and `inline-drawer` dock at the bottom by default. The other modes dock on the right. Change this with `dockPosition`.

Give an embedded chat a parent with a height. Otherwise the message list grows with its content.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function FloatingChat() {
  return <OmniChat transport={transport} display="floating" title="Travel guide" />;
}
```

For the inline modes, pass the content beside the chat as `host`.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ItineraryWithChat() {
  return (
    <OmniChat
      transport={transport}
      display="inline-sheet"
      title="Travel guide"
      host={<article><h2>Kyoto itinerary</h2><p>Train at 09:00 from platform 6.</p></article>}
      trigger={<button type="button">Ask about this trip</button>}
    />
  );
}
```

### Save sessions

`OmniChat` keeps no history by default. Set `sessionStorage` to show the session list and save each turn.

| Value | Result |
| --- | --- |
| `{ mode: "disabled" }` | Default. No session list and nothing saved |
| `{ mode: "memory" }` | Sessions last until the component unmounts |
| `createApiSessionAdapter({ baseUrl })` | Sessions are saved through your HTTP API |
| Your own `SessionStorageAdapter` | Sessions are saved wherever you choose |

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

export function ChatWithSessions() {
  return <OmniChat transport={transport} sessionStorage={sessionStorage} />;
}
```

The API adapter expects these routes under `baseUrl`. Every response body is JSON.

| Request | Response |
| --- | --- |
| `GET ?limit&query&archived&tag&cursor` | `{ sessions, nextCursor }` |
| `POST` with an `Idempotency-Key` header | The new `SessionRecord` |
| `GET /:id` | A `SessionSnapshot`, or 404 |
| `PATCH /:id` | The updated `SessionRecord` |
| `DELETE /:id` | Any successful status |
| `POST /:id/messages` with `{ messages }` | A new version, or 204 |

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createApiSessionAdapter } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessions = createApiSessionAdapter({ baseUrl: "/api/sessions" });

export function SavedChat() {
  return <OmniChat transport={transport} sessionStorage={sessions} sessionVariant="inline-sheet" />;
}
```

- Send an `ETag` with each session and reject a write with status 412 when its `If-Match` header is out of date. The user can then reload the session or keep their version as a copy.
- The adapter retries status 429 and 503 three times, after 500, 1000 and 2000 ms.
- The store keeps the messages of the five most recent sessions in memory. It loads older ones through the adapter.
- A failed save shows "Could not save this conversation." with a Retry button. The reply stays on screen.

### Choose a model

There are two ways to offer models. In both, the selected model goes to your endpoint as `forwardedProps.modelId`, together with its parameters.

To load the list from your server, set `modelSelector`. `true` requests `GET /api/models` when the user opens the picker.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatWithModels() {
  return <OmniChat transport={transport} modelSelector={{ modelsEndpoint: "/api/models" }} />;
}
```

The endpoint uses the OpenAI list format. Only `id` is required for each model. `reasoning.allowed_options` adds a reasoning control with those choices.

```json
{
  "data": [
    { "id": "guide-large", "owned_by": "Example", "reasoning": { "allowed_options": ["low", "medium", "high"], "default": "medium" } },
    { "id": "guide-small", "owned_by": "Example" }
  ],
  "defaultModel": "guide-small"
}
```

To define the list in code, pass `models`. Use this when you need to declare modalities, tool support or default parameters.

```tsx
import { OmniChat, type ModelDefinition } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const models: ModelDefinition[] = [{
  id: "guide-large",
  provider: "Example",
  displayName: "Guide Large",
  contextWindowTokens: 128_000,
  modalities: ["text", "image"],
  capabilities: {
    reasoning: true,
    reasoningOptions: ["low", "medium", "high"],
    toolCalling: true,
    structuredOutputs: true,
    a2uiCatalogIds: ["https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"],
  },
  defaultParameters: { reasoningEffort: "medium" },
}];

export function ReasoningChat() {
  return (
    <OmniChat transport={transport} models={models} defaultModelId="guide-large" modelSelector={{}}
      mapReasoning={effort => ({ reasoning_effort: effort })} />
  );
}
```

Use `mapReasoning(effort, modelId)` on `OmniChat` or `ChatManager` to translate the selected effort into request fields. It runs on send, edit and regenerate, including non-streaming turns. The session keeps the original selection. Without a mapper, the transport receives `reasoningEffort` unchanged. With no selection, the mapper is skipped.

For example, for a backend that accepts a boolean for Gemma and effort levels for other models, pass this callback as `mapReasoning`.

```ts
import type { ChatManagerProps } from "omnichatkit";
import type { JsonValue } from "omnichatkit/core";

export const mapReasoning: ChatManagerProps["mapReasoning"] = (effort, modelId): Record<string, JsonValue> => {
  if (modelId === "google/gemma-4-e4b") return { thinking: effort === "on" };
  if (effort === "on" || effort === "off") return {};
  return { reasoning_effort: effort };
};
```

The returned JSON fields replace `reasoningEffort` in `forwardedProps`. Return `{}` to omit it. AG-UI sends these fields inside `forwardedProps`, Classic merges them into the request body, and custom transports choose what to forward. For providers that expect nested fields you can return `{ chat_template_kwargs: { enable_thinking: effort === "on" } }`. Match the fields to your backend. In the local preview, `thinking` is a flag for the server route, which adds Gemma 4's `<|think|>` system marker only for On.

Reasoning text appears in a collapsible "Thought" block. It comes from the adapter's reasoning events, or from text between `<think>` and `</think>`. Set `showReasoningAfterGeneration={false}` to remove the block when the reply finishes.

### Accept attachments

Set `acceptedFileTypes` to show the file picker. The active model must also list a matching value in `modalities`. Without a model that accepts files, images, audio or video, there is nothing to attach.

```tsx
import { OmniChat, type ModelDefinition } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const models: ModelDefinition[] = [{
  id: "vision", provider: "Example", displayName: "Vision", contextWindowTokens: 128_000,
  modalities: ["text", "image", "file"],
  capabilities: { reasoning: false, toolCalling: false, structuredOutputs: false, a2uiCatalogIds: [] },
}];

export function AttachmentChat() {
  return (
    <OmniChat transport={transport} models={models} defaultModelId="vision"
      acceptedFileTypes={["image/*", ".pdf"]} />
  );
}
```

- AG-UI messages carry each file as a `binary` part with base64 `data` or a `url`. Classic messages carry a `file` part with a data URL.
- The A2A and MCP adapters send text only, so the picker does not appear with them.
- Files are read in the browser and sent in the request body. The server proxy rejects bodies above 2 MiB unless you raise `maxBodyBytes`.

### Add voice input

Import `VoiceInput` separately and pass it to the chat. This keeps it out of your bundle when you do not use it.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { VoiceInput } from "omnichatkit/ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function VoiceChat() {
  return <OmniChat transport={transport} voiceInput={VoiceInput} showVoiceLabel />;
}
```

It uses the browser's speech recognition and adds the transcript to the message. The browser may send audio to its own speech service. In a browser without support, pressing the button shows a message.

### Choose streaming or complete replies

Replies stream by default. Set `streaming={false}` to show the text and reasoning together when the reply is complete. Tool calls and approvals still appear as they happen. A change applies to the next message.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function CompleteReplyChat() {
  return <OmniChat transport={transport} streaming={false} />;
}
```

The Classic adapter also sends `stream: false` in the request body. The AG-UI, A2A and MCP requests do not change.

### Run tools and ask for approval

Register a browser tool with [`useToolAction`](#usetoolaction) in a component below the provider. The agent receives its name, description and parameters, and the tool runs when the agent calls it. The result goes back to the agent in a follow-up request.

Set `requiresApproval` for anything that spends money, sends data or cannot be undone. The user can approve the call, edit its arguments or reject it with a reason.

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

`ChatManager` shows pending approvals above the composer. If you build your own layout without it, render [`HITLInterruptBar`](#hitlinterruptbar).

Tools that run on your server appear as they stream in, with their results. Send a result for each call. Without one, the call keeps the status "Running".

Hide tool activity with `showToolCalls={false}`. Tools, approvals and surfaces still work. To change how a call looks, register a renderer by tool name.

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

A key can be an exact tool name, a prefix such as `calendar:*`, or `*` for every other tool. If a renderer fails, the standard view replaces it.

### Render A2UI surfaces

A surface arrives as a series of A2UI v1.0 messages: `createSurface`, then `updateComponents` and `updateDataModel` as it changes, and `deleteSurface` when it is done. `OmniChat` and `ChatManager` process them and show each surface beside the message that created it. Components refer to their children by ID, and the component with the ID `root` is the entry point.

`{ "@path": "/name" }` binds a property to the data model. `{ "@call": "formatString", "args": {…} }` computes it. This form keeps the button disabled until the user enters a name.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "guide-form",
    "dataModel": { "name": "" },
    "components": [
      { "id": "root", "component": "Column", "children": ["greeting", "name", "submit"] },
      {
        "id": "greeting",
        "component": "Text",
        "text": { "@call": "formatString", "args": { "value": "Passenger: ${/name}" } }
      },
      { "id": "name", "component": "TextField", "label": "Name", "value": { "@path": "/name" } },
      {
        "id": "submit",
        "component": "Button",
        "child": "submitLabel",
        "variant": "primary",
        "action": { "event": { "name": "savePassenger", "context": { "name": { "@path": "/name" } } } },
        "@checks": [
          {
            "condition": { "@call": "required", "args": { "value": { "@path": "/name" } } },
            "message": "Enter a name"
          }
        ]
      },
      { "id": "submitLabel", "component": "Text", "text": "Save passenger" }
    ]
  }
}
```

When the user presses the button, the adapter sends the `savePassenger` action to your agent. The AG-UI adapter posts `{ envelope, metadata }` to `envelopeUrl`, or to `url` if you did not set one. Return a JSON array of A2UI messages to update the surface, or an empty response.

`a2uiCanvasMode` controls where surfaces appear. `inline` is the default. `docked` shows the latest surface beside the chat, `tabs` shows all of them there, and `modal` adds a button that opens the surface.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function DockedSurfaceChat() {
  return <OmniChat transport={transport} a2uiCanvasMode="docked" />;
}
```

### Display a tool result as A2UI

If your agent returns a surface inside a tool result, pass the optional `a2ui` prop to `ChatManager` or `OmniChat`. This example selects a nested field from the result of `lookupTrain`.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function TrainChat() {
  return <OmniChat transport={transport} a2ui={{ toolName: "lookupTrain", identifier: "/display/ui" }} />;
}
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

- `toolName` matches exactly, including case. Omitting it disables the lookup. Native A2UI events continue to work.
- Omit `identifier` to use the entire result. Use `"ui"` for a top-level field or a JSON Pointer such as `"/items/0/ui"` for nested data. Use `~1` for a slash and `~0` for a tilde inside a pointer segment.
- The selected value can be a v1.0 message, an ordered array of messages, or their JSON string. Missing fields and invalid messages produce no surface. The original tool output is preserved.
- The setting also works with client tools registered through `useToolAction`. Send each `createSurface` once and use updates for later changes.

### Add a custom catalog

A catalog tells an agent which components it can use and tells the renderer how to draw them. `defineCatalog` checks the definition and throws if the schema and the renderers do not match. Pass catalogs with `a2uiCatalogs`. The Basic Catalog is always registered.

Each renderer receives the component as the agent sent it, so bindings are not resolved. Read [`BasicCatalogContext`](#basiccatalogcontext) to reach the surface and send an action.

```tsx
import { useContext } from "react";
import { OmniChat } from "omnichatkit";
import { defineCatalog, type Component } from "omnichatkit/a2ui";
import { BasicCatalogContext } from "omnichatkit/a2ui/catalog-basic";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { Button } from "omnichatkit/ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

function SeatPicker({ item }: { item: Readonly<Component> }) {
  const surface = useContext(BasicCatalogContext);
  const seats = Array.isArray(item.seats) ? item.seats.map(String) : [];
  return (
    <div role="group" aria-label="Seats">
      {seats.map(seat => (
        <Button key={seat} variant="outline" onClick={() => {
          void surface?.processor.dispatchAction(surface.surfaceId, item.id, {
            event: { name: "pickSeat", context: { seat } },
          });
        }}>{seat}</Button>
      ))}
    </div>
  );
}

const travel = defineCatalog({
  catalogId: "https://example.com/catalogs/seats",
  schema: {
    components: {
      SeatPicker: {
        type: "object",
        properties: { component: { const: "SeatPicker" }, seats: { type: "array", items: { type: "string" } } },
        required: ["component", "seats"],
      },
    },
  },
  components: { SeatPicker: item => <SeatPicker item={item} /> },
});

export function SeatChat() {
  return <OmniChat transport={transport} a2uiCatalogs={[travel]} />;
}
```

The agent can then mix it with Basic components by setting `@catalogId`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "seat-choice",
    "components": [
      { "id": "root", "component": "Column", "children": ["title", "seats"] },
      { "id": "title", "component": "Text", "text": "### Choose a seat" },
      {
        "id": "seats",
        "component": "SeatPicker",
        "@catalogId": "https://example.com/catalogs/seats",
        "seats": ["12A", "12B", "14C"]
      }
    ]
  }
}
```

A catalog can also define functions with `functions`. Each needs an entry in the schema and an `execute(args, { signal, formatString })` callback. The schema's `allowedCallers` decides who may call it: `rendererOnly` (default), `agentOnly` or `rendererOrAgent`.

### Build a headless chat

The provider does not require `ChatManager`. This component appends its own messages, starts a stream and renders the text itself.

```tsx
import { OmniChatProvider, useChatStore, useOmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { getActiveThread } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionId = "quick-question";

function QuickQuestion() {
  const { store, startStream } = useOmniChat();
  const state = useChatStore(current => current);
  const reply = getActiveThread(state).findLast(message => message.role === "assistant");
  const text = reply?.parts.flatMap(part => part.type === "text" ? [part.text] : []).join("");

  function ask() {
    const now = Date.now();
    if (!store.getState().activeSessionId) {
      store.dispatch({ type: "session/upsert", session: {
        id: sessionId, title: "Quick question", createdAtMs: now, updatedAtMs: now,
        pinned: false, archived: false, tags: [], modelId: null, modelParameters: {},
      } });
      store.dispatch({ type: "session/select", sessionId });
    }
    const parentId = getActiveThread(store.getState()).at(-1)?.id ?? null;
    const id = crypto.randomUUID();
    const replyId = crypto.randomUUID();
    const content = "When is the next train?";
    store.dispatch({ type: "message/append", message: {
      id, sessionId, parentId, role: "user", createdAtMs: now,
      parts: [{ type: "text", id: "text", text: content, isStreaming: false }],
    } });
    store.dispatch({ type: "message/append", message: {
      id: replyId, sessionId, parentId: id, role: "assistant", createdAtMs: now, parts: [],
    } });
    startStream(replyId, {
      threadId: sessionId, runId: crypto.randomUUID(), messages: [{ id, role: "user", content }],
    });
  }

  return (
    <>
      <button type="button" onClick={ask} disabled={state.stream.activeMessageId !== null}>Next train?</button>
      <p role="status">{text || state.stream.lastError?.message}</p>
    </>
  );
}

export function HeadlessChat() {
  return <OmniChatProvider config={{ transport }}><QuickQuestion /></OmniChatProvider>;
}
```

`startStream` runs registered tools and applies A2UI messages, as `ChatManager` does. Outside React, `createOmniChatStore` from `omnichatkit/core` provides the same state. Pass that store to `OmniChatProvider` to share it, as in this example.

```tsx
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

### Replace parts of the chat

Pass `components` to replace a part and `classNames` to add classes to it. Both work on `OmniChat` and on the individual components.

```tsx
import { OmniChat, type OmniChatSlotComponents } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const components: Partial<OmniChatSlotComponents> = {
  EmptyState: ({ className }) => <p className={className}>Ask about trains, seats or platforms.</p>,
};

export function CustomChat() {
  return <OmniChat transport={transport} components={components} classNames={{ composer: "trip-composer" }} />;
}
```

Define slot components outside your component, as here. A new function on every render makes React remount the part and lose its state.

| Area | `components` keys |
| --- | --- |
| Chat | `ChatHeader`, `EmptyState`, `MessageList`, `MessageItem` |
| Message | `MessageAvatar`, `MessageHeader`, `MessageText`, `ReasoningBlock`, `ToolActivity`, `Attachment`, `MessageActions`, `EditButton`, `CopyButton` |
| Composer | `Composer`, `ComposerInput`, `ComposerToolbar`, `AttachButton`, `VoiceInput`, `SendButton`, `StopButton` |
| Sessions | `SessionToolbar`, `SessionSearch`, `SessionItem`, `SessionActions`, `SessionLoading`, `SessionEmpty`, `SessionSearchEmpty`, `SessionError` |
| Models | `ModelSelector`, `ModelTrigger`, `ModelItem`, `ParameterControls` |

`classNames` uses the same names in lower camel case, such as `messageText`. It also accepts `chatManager`, `attachments`, `sessionManager`, `sessionPanel`, `sessionList`, `sessionRow`, `modelPanel`, `modelSearch` and `modelSwitch`.

Forward `className` and the props that a control receives, such as `onClick` and `disabled`. Keep a visible name or an `aria-label` on buttons.

### Observe and change requests

Middleware runs in order. Return a value to replace the input, return nothing to observe it, or throw to stop it.

| Hook | Runs |
| --- | --- |
| `onBeforeSend(request)` | Before each request |
| `onBeforePersist(input)` | Before `{ session }` or `{ messages }` is written to session storage |
| `onStreamChunk(event)` | For each event from the adapter |
| `onToolInvoke(call)` | Once for each tool call |
| `onA2UIAction(action)` | Before an A2UI action is sent |
| `onError(error)` | When a request, event or hook fails. A failed save calls it only if `onBeforePersist` failed |

A telemetry sink receives spans, metrics and audit records. Audit records cover approvals, rejections, edited arguments, tool runs, A2UI actions and links that a surface opens. They contain a SHA-256 hash of the payload and never the payload itself. A tool run or A2UI action is stopped if its audit record fails.

| Metric | Measures |
| --- | --- |
| `chat.stream.ttft_ms`, `chat.stream.tokens_per_sec` | Time to the first token and speed of a reply |
| `chat.stream.cleanup_error` | Connections that failed to close |
| `chat.session.cache_hit` | `1` when a session was still in memory, else `0` |
| `tool.execution.duration_ms`, `tool.status.count` | Time and outcome of each tool call |
| `a2ui.message.validate_ms`, `a2ui.message.apply_ms` | Time to check and apply each A2UI message |
| `a2ui.frame.dropped_count` | Rejected A2UI messages |
| `ui.motion.frame_drop_count` | Frames missed at 60 fps during a reply |
| `ui.render.error_count` | Interface parts that failed to render |

```tsx
import { OmniChat, type OmniChatMiddleware, type TelemetrySink } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

const middleware: OmniChatMiddleware[] = [{
  onBeforeSend: request => ({ ...request, forwardedProps: { ...request.forwardedProps, locale: navigator.language } }),
  onError: error => { console.error("Chat request failed", error); },
}];

const telemetry: TelemetrySink = {
  startSpan(name) {
    const startedAt = performance.now();
    return { end: () => { console.debug(name, performance.now() - startedAt); } };
  },
  recordMetric: (name, value) => { console.debug(name, value); },
  recordAudit: event => { console.info(event.eventType, event.payloadHash); },
};

export function ObservedChat() {
  return <OmniChat transport={transport} middleware={middleware} telemetry={telemetry} />;
}
```

### Mask saved text

Use `onBeforePersist` to remove private data before it reaches session storage. The input is either `{ messages }` or `{ session }`. Mask both, because a session takes its title from the first message. If the hook throws, nothing is saved and the user can retry.

```tsx
import { OmniChat, type OmniChatMiddleware } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;
const mask = (text: string) => text.replace(/\b(?:\d[ -]?){13,19}\b/g, "[card number]");

const middleware: OmniChatMiddleware[] = [{
  onBeforePersist(input) {
    if ("session" in input) {
      const { title } = input.session;
      return { session: { ...input.session, ...(title && { title: mask(title) }) } };
    }
    return { messages: input.messages.map(message => ({
      ...message,
      parts: message.parts.map(part => part.type === "text" ? { ...part, text: mask(part.text) } : part),
    })) };
  },
}];

export function MaskedChat() {
  return <OmniChat transport={transport} sessionStorage={sessionStorage} middleware={middleware} />;
}
```

- Messages can also hold private data in reasoning, tool and file parts. Mask every part type that your app uses.
- The open chat keeps the original text until the session is loaded again. To mask what the agent receives, use `onBeforeSend`.
- `SessionManager` applies the hook to its own writes. If you save turns yourself, wrap your storage with `useOmniChat().wrapStorage(storage)` and write through the result.

### Limit links and media

Surfaces only open HTTP(S) links and load safe media addresses. Set `urlPolicy` to allow fewer. It receives the full link, or the media address from the agent, and `{ sessionId }`. Return `true` to allow the address.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const hosts = new Set(["example.com", "images.example.com"]);

export function TrustedLinksChat() {
  return (
    <OmniChat transport={transport} urlPolicy={url => {
      // Relative media addresses belong to your own site.
      const { host } = new URL(url, window.location.href);
      return host === window.location.host || hosts.has(host);
    }} />
  );
}
```

A blocked link shows "Action failed. Try again." and blocked media is left out. The policy covers Basic Catalog components. Check addresses in your own catalog components yourself.

### Theming

Choose `light` (default), `dark` or `high-contrast`. Styles apply only inside OmniChatKit components, and two chats on one page can use different themes.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function GreenChat() {
  return <OmniChat transport={transport} theme={{ mode: "dark", seed: { accentHue: 155, accentChroma: 0.12 } }} />;
}
```

`seed` changes the accent color. `accentHue` is an OKLCH hue in degrees and `accentChroma` is its strength.

For finer control, override the CSS variables. The library's rules are in the `omnichat` cascade layer, so your normal rules take precedence.

```css
[data-omnichat-root] {
  --oc-bubble-user-bg: oklch(0.93 0.04 155);
  --oc-ring: oklch(0.45 0.15 155);
}
```

| Variables | Use |
| --- | --- |
| `--oc-bg`, `--oc-surface`, `--oc-surface-raised` | Page, panel and raised backgrounds |
| `--oc-fg`, `--oc-fg-muted`, `--oc-border`, `--oc-ring` | Text, borders and the focus ring |
| `--oc-accent`, `--oc-accent-hover`, `--oc-accent-active`, `--oc-accent-subtle`, `--oc-accent-fg` | Primary actions and selection |
| `--oc-success`, `--oc-warning`, `--oc-destructive` | Status colors |
| `--oc-bubble-user-bg`, `--oc-bubble-assistant-bg` | Message backgrounds |
| `--oc-tool-surface`, `--oc-reasoning-surface`, `--oc-a2ui-card-bg`, `--oc-a2ui-card-nested-bg` | Tool, reasoning and A2UI surfaces |

Every element also has a `data-slot` attribute, such as `[data-slot="oc-button"]`, for targeted rules. The reference lists the slot of each component.

If you use Tailwind CSS v4, import `omnichatkit/tokens.css` after Tailwind to use the variables as theme colors. You still need `omnichatkit/styles.css` for the components.

Set `motionPreset` to `fluid` (default), `snappy`, `minimal` or `none`. All presets follow the user's reduced motion setting.

### Adapters

Every adapter returns a `TransportAdapter`. They share these options.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string` | Required | Endpoint for each request |
| `headers` | `Record<string, string>` | None | Extra request headers. Do not put secrets here |
| `fetch` | Fetch-compatible function | Global `fetch` | Custom request function |
| `timeoutMs` | `number` | `30000` | Longest wait for the headers or the next chunk |
| `maxFrameBytes` | `number` | `1048576` | Largest event or response |

#### AG-UI

Use `createAGUIAdapter` from `omnichatkit/adapters/ag-ui`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `envelopeUrl` | `string` | `url` | Receives A2UI actions and function replies as `{ envelope, metadata }` |

The request body contains `threadId`, `runId`, `messages`, `state`, `tools`, `context` and `forwardedProps`. The response is an event stream.

| Event | Result |
| --- | --- |
| `RUN_STARTED`, `RUN_FINISHED` | Start and end of the run. A stream must end with `RUN_FINISHED` or `RUN_ERROR` |
| `RUN_ERROR` | Shows `message` as an error |
| `TEXT_MESSAGE_CONTENT` | Adds `delta` to the reply |
| `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END` | A tool call and its streamed arguments |
| `TOOL_CALL_RESULT` | Result of a server tool. Send it after `TOOL_CALL_END`, in the same run |
| `STATE_DELTA` | Sent to middleware as a `state-delta` event |
| `CUSTOM` with `name: "a2ui"` | One A2UI message, or an array of them, in `value` |

Other events are ignored.

#### A2A

Use `createA2AAdapter` from `omnichatkit/adapters/a2a` with an A2A v1.0 JSON-RPC endpoint.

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

#### MCP

Use `createMCPAdapter` from `omnichatkit/adapters/mcp`. Each message calls one tool on the server.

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

- Surfaces can come from an `a2ui://` resource named in the tool's `_meta`, or from the tool result.
- The names `a2ui_action`, `a2ui_error`, `a2ui_call_function` and `a2ui_function_response` are reserved for surface traffic.
- Call `clearSession(threadId)` when you delete a conversation.

#### Classic

Use `createClassicAdapter` from `omnichatkit/adapters/classic` for AI SDK endpoints and for your own JSON or SSE format. Without options it speaks the AI SDK UI message format.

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

The same entry exports `readJSON(chunks, limit)` and `readSSE(chunks, limit)`, which parse a byte stream with a size limit.

#### Custom transport

Any object with `protocol` and `send` works. `send` yields normalized events and must end with `run-finished` or an `error`.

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

Add `sendProtocolEnvelope` to receive A2UI actions, and `negotiateCapabilities` to agree on catalogs when the model changes.

### Server configuration

`createOmniChatHandler` from `omnichatkit/server` returns a Fetch handler that forwards requests to one backend. Mount it for `OPTIONS` as well as the methods you use.

```ts
import { createOmniChatHandler } from "omnichatkit/server";

async function findUser(request: Request) {
  const session = request.headers.get("cookie");
  // Look the session up in your own auth system.
  return session ? { userId: "user-1", tenantId: "tenant-1", roles: ["traveler"] } : null;
}

export const handler = createOmniChatHandler({
  basePath: "/api",
  backendUrl: process.env.AGENT_URL,
  authenticate: findUser,
  identitySigningKey: process.env.IDENTITY_SIGNING_KEY,
  rateLimit: ({ identity }) => ({ allowed: identity !== undefined, retryAfterSeconds: 10 }),
  allowedModels: ["guide-small", "guide-large"],
  resolveUpstream: () => ({
    headers: { Authorization: `Bearer ${process.env.AGENT_API_KEY ?? ""}` },
  }),
});
```

| Option | Default | Description |
| --- | --- | --- |
| `backendUrl` | None | Backend address, with an optional path. Without it, requests get status 503 |
| `basePath` | `/api` | Mount path to remove. `/api/chat` becomes `/chat` on the backend |
| `cors` | Same origin | `{ origins, credentials }` for other origins |
| `authenticate` | None | Returns `{ userId, tenantId, roles }`, or `null` for status 401 |
| `identitySigningKey` | None | Secret of at least 32 bytes. Required with `authenticate` |
| `rateLimit` | None | Returns `{ allowed, retryAfterSeconds }`. Runs before the body is read |
| `maxBodyBytes` | 2 MiB | Largest request body |
| `allowedModels` | Any | Model IDs that requests may name |
| `resolveUpstream` | None | Returns headers for the backend. The place for API keys |
| `macroExpander` | None | Returns the [macro expander](#expand-server-macros) for a session |
| `security` | None | `apiKey`, `bearerToken`, `jwt` and `customMiddleware` checks |
| `identifyUser` | None | Older identity callback. Use `authenticate` |

- The backend receives the user in `X-User-Id`, `X-Tenant-Id` and `X-User-Roles`, and as a signed HS256 token in `X-Identity-Signature`. Verify the token there, including its 60-second expiry and its audience, which is the backend origin.
- Identity headers sent by the browser are removed.
- The proxy waits 30 seconds for the backend's headers. A stream can then run for as long as it needs, and stops when the user leaves.
- `serveOmniChat` is deprecated. Use `createOmniChatHandler`.

### Expand server macros

A macro lets the model write one component that your server expands into several. Create one `MacroExpander` for each authenticated tenant and chat session. Keep that instance across turns, process turns in order and release it when the session ends. Your server owns session storage and expiry.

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

Use the returned `inferenceCatalog` in the model prompt. The renderer keeps the original catalog. Supply a `validate` callback for value constraints. The expander checks required fields and the A2UI message, and does not compile your schema at runtime.

For direct integration, call `expander.transformToTransport(message)` or `expander.transformBatch(messages)`. A batch commits its surface changes only after all messages validate. Expansions must be synchronous, keep the ID of the macro on one component, and produce components with distinct IDs. Use `@catalogId` on components that belong to a different catalog from the surface default.

For the proxy, set `macroExpander` on `createOmniChatHandler` to a callback that finds the session's expander from the verified identity and request. Return `undefined` to skip expansion. The proxy transforms successful JSON, NDJSON, JSONL and SSE replies, including AG-UI A2UI custom events and Classic `data-a2ui` frames. Each input frame is limited to 2 MiB. A failed expansion ends the stream with an error before that frame is sent.

### Parse streaming inference

Use `createInferenceFormatAdapter` on the agent server to turn model output into text and validated A2UI messages. It accepts a synchronous or asynchronous iterable of strings or UTF-8 bytes.

| `format` | Input |
| --- | --- |
| `jsonl` | One message per line |
| `sse` | Messages in event data. Also accepts `event: text` and `[DONE]` |
| `express` | Prose that contains `<a2ui>…</a2ui>` blocks. Requires `compileExpress` |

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

Your compiler receives the contents of each complete block and returns one v1.0 message or an array. Consume `{ type: "text", text }` and `{ type: "a2ui", payload }` events in order. The adapter already expands macros when you pass a session, so do not expand them again in the proxy. Each record or block is limited to 2 MiB.

To ask the model for corrections, pass `retry({ attempt, errors })` and return a replacement. `attempt` starts at 1. `maxRetries` accepts 0 through 2 and defaults to 2. Without `retry`, invalid JSON or an invalid message throws `InferenceValidationError`, whose `errors` describe each problem. Compiler and transport failures are passed on unchanged. `validateWithRetry(value, options)` applies the same rules to a single value and returns an array of valid messages.

### Troubleshooting

| Problem | Likely cause and fix |
| --- | --- |
| Components have no styles | Import `omnichatkit/styles.css` once. Wrap UI primitives in [`ThemeScope`](#themescope) |
| "Chat hooks must be used inside OmniChatProvider" | Move the component below [`OmniChatProvider`](#omnichatprovider). A hook does not work in the component that renders the provider |
| "AG-UI stream ended before RUN_FINISHED" | End the stream with `RUN_FINISHED` or `RUN_ERROR` |
| The reply appears all at once | A server or proxy is buffering. Send `Cache-Control: no-store, no-transform` and disable buffering and compression for the route |
| A request times out | The adapter waits 30 seconds for the next chunk. Send a comment line such as `: ping` or raise `timeoutMs` |
| The chat resets on navigation or edits | The provider remounted. Keep the same `key`, or pass your own `store` |
| Changed `models` or `telemetry` settings have no effect | Store settings apply once. Give the provider a new `key` to start again |
| No attachment button | Set `acceptedFileTypes` and select a model with matching `modalities` |
| A surface does not appear | It needs a component with the ID `root`, and `version` must be `"1.0"`. Validate the message with `validateAgentToRenderer` and read its `errors` |
| "Canvas requires a registered catalog renderer" | Register the catalog with `a2uiCatalogs`, and check `catalogId` or `@catalogId` |
| "Expected a unique, nonempty tool name" | Two mounted components register the same tool |
| "Unknown default model" | `defaultModelId` must match an entry in `models` |
| Requests from another origin get status 403 | Add the origin to `cors.origins` in the server handler |
| "No backend configured", status 503 | Set `backendUrl`. Check the environment variable on the server |

## Chat components

Import these from `omnichatkit`. All of them except `OmniChat` need `OmniChatProvider`, unless the section says otherwise.

Several components share these two props.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `components` | `Partial<OmniChatSlotComponents>` | None | [Replaces parts](#replace-parts-of-the-chat) |
| `classNames` | `Partial<OmniChatClassNames>` | None | Adds classes to parts |

### OmniChat

A complete chat with layout, sessions, model selection, tools and A2UI. It creates its own provider, so do not wrap it in another one.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `transport` | `TransportAdapter` | Required | Connection to your agent. See [Adapters](#adapters) |
| `display` | `ChatDisplayMode` | `"embedded"` | [Layout mode](#choose-a-layout) |
| `dockPosition` | `"left" \| "right" \| "top" \| "bottom"` | By mode | Side for panels |
| `title` | `string` | `"Chat"` | Panel and chat title |
| `host` | `ReactNode` | None | Content beside an inline panel |
| `trigger` | `ReactElement` | Built-in button | Button that opens a panel. It must accept a ref and props |
| `open` | `boolean` | Uncontrolled | Controls whether the panel is open |
| `defaultOpen` | `boolean` | `false` | Initial state when uncontrolled |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The panel opened or closed |
| `sessionStorage` | `SessionStorageAdapter \| { mode: "disabled" \| "memory" }` | Disabled | [Session storage](#save-sessions) |
| `sessionVariant` | `"inline-drawer" \| "inline-sheet" \| "drawer" \| "sheet" \| "none"` | `"inline-drawer"` with storage, else `"none"` | Style of the session list |
| `models` | `readonly ModelDefinition[]` | None | Models defined in code |
| `defaultModelId` | `string` | None | Model for a new chat. Throws if it is not in `models` |
| `modelSelector` | `boolean \| ModelSelectorProps` | `false` | Shows the [model picker](#modelselector) in the composer |
| `theme` | `Theme \| ThemeConfig` | `"light"` | [Theme](#theming), or `{ mode, seed }` |
| `motionPreset` | `"fluid" \| "snappy" \| "minimal" \| "none"` | `"fluid"` | Animation style |
| `streaming` | `boolean` | `true` | `false` shows complete replies only |
| `mapReasoning` | `(effort, modelId) => Record<string, JsonValue>` | None | Maps the selected effort to provider request fields |
| `attachments` | `boolean` | On with `acceptedFileTypes` | Shows the file picker |
| `acceptedFileTypes` | `string \| readonly string[]` | None | MIME types, wildcards or extensions |
| `voiceInput` | `boolean \| ComponentType<VoiceInputProps>` | `false` | Pass [`VoiceInput`](#voiceinput) |
| `showVoiceLabel` | `boolean` | `false` | Shows "Listening" in the voice button |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolRenderers` | `ToolRendererRegistry` | None | Renderers by tool name |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Full [tool view configuration](#toolcallcontainer). Takes precedence over `toolRenderers` |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showJumpLabel` | `boolean` | `false` | Shows text beside the jump arrow |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `a2ui` | `{ toolName?: string; identifier?: string }` | None | [Tool result to render as a surface](#display-a-tool-result-as-a2ui) |
| `a2uiCatalogs` | `readonly CatalogDefinition[]` | None | [Custom catalogs](#add-a-custom-catalog) |
| `a2uiCanvasMode` | `"inline" \| "docked" \| "modal" \| "tabs"` | `"inline"` | Where surfaces appear |
| `middleware` | `readonly OmniChatMiddleware[]` | None | [Request hooks](#observe-and-change-requests) |
| `urlPolicy` | `UrlPolicy` | None | [Limits links and media](#limit-links-and-media) in surfaces |
| `telemetry` | `TelemetrySink` | None | Spans, metrics and audit records |
| `components` | `Partial<OmniChatSlotComponents>` | None | Replacement parts |
| `classNames` | `Partial<OmniChatClassNames>` | None | Classes for parts |
| `ref` | `Ref<HTMLDivElement>` | None | Root element |

**Styling:** the root is `[data-slot="oc-omni-chat"]`. **Accessibility:** new replies and errors are announced, panels trap and restore focus, and all actions work from the keyboard.

```tsx
import { useState } from "react";
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function SupportDrawer() {
  const [open, setOpen] = useState(false);
  return (
    <OmniChat transport={transport} display="drawer" dockPosition="right" title="Support"
      open={open} onOpenChange={setOpen} trigger={<button type="button">Contact support</button>} />
  );
}
```

### OmniChatProvider

Owns one chat: its store, transport, A2UI processor, tools, theme and motion settings.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `config` | `OmniChatConfig` | Required | Settings, listed below |
| `store` | `OmniChatStore` | Created internally | Your own store from `createOmniChatStore`. It survives an unmount |
| `children` | `ReactNode` | None | Chat parts and your components |

| `config` field | Type | Default | Description |
| --- | --- | --- | --- |
| `transport` | `TransportAdapter` | Required | Connection to your agent |
| `models` | `readonly ModelDefinition[]` | None | Available models |
| `rehydrate` | `(sessionId) => Promise<{ messages } \| null>` | None | Loads messages of a session that is no longer in memory |
| `telemetry` | `TelemetrySink` | None | Spans, metrics and audit records |
| `instanceId` | `string` | Generated | Stable name for this chat |
| `theme`, `seed` | See [`ThemeScope`](#themescope) | `"light"` | Theme and accent |
| `motionPreset` | `MotionPreset` | `"fluid"` | Animation style |
| `a2uiCatalogs` | `readonly CatalogDefinition[]` | None | Custom catalogs |
| `middleware` | `readonly OmniChatMiddleware[]` | None | Request hooks |
| `urlPolicy` | `UrlPolicy` | None | [Limits links and media](#limit-links-and-media) in surfaces |

`models` and `rehydrate` apply when the store is created. Use a new React `key` to start again with different values. The provider renders a `ThemeScope`, so its element is `[data-omnichat-root]`.

```tsx
import { ChatManager, OmniChatProvider, SessionManager } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createMemorySessionAdapter } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const storage = createMemorySessionAdapter();

export function ProviderExample() {
  return (
    <OmniChatProvider config={{ transport, theme: "dark", rehydrate: id => storage.get(id) }}>
      <SessionManager storage={storage} variant="sheet" />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

`SessionManager` only lists and loads sessions. `OmniChat` also saves each turn. In your own layout, call `storage.create` and `storage.appendMessages` when a turn ends. Wrap the storage with [`wrapStorage`](#mask-saved-text) first if you use `onBeforePersist`.

### ChatManager

The message list, pending approvals and composer in one component.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `streaming` | `boolean` | `true` | `false` shows complete replies only |
| `mapReasoning` | `(effort, modelId) => Record<string, JsonValue>` | None | Maps the selected effort to provider request fields |
| `a2ui` | `{ toolName?: string; identifier?: string }` | None | [Tool result to render as a surface](#display-a-tool-result-as-a2ui) |
| `attachments` | `boolean` | On with `acceptedFileTypes` | Shows the file picker |
| `acceptedFileTypes` | `string \| readonly string[]` | None | MIME types, wildcards or extensions |
| `voiceInput` | `boolean \| ComponentType<VoiceInputProps>` | `false` | Adds dictation |
| `showVoiceLabel` | `boolean` | `false` | Shows "Listening" in the voice button |
| `modelSelector` | `boolean \| ModelSelectorProps` | `false` | Shows the model picker |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Tool view configuration |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showJumpLabel` | `boolean` | `false` | Shows text beside the jump arrow |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-chat-manager"]`. **Accessibility:** a hidden status region announces when a reply starts, finishes or fails.

```tsx
import { ChatManager, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatManagerExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <ChatManager showToolCalls={false} showEditLabel />
    </OmniChatProvider>
  );
}
```

### MessageList

The messages of the active session, with automatic scrolling. Lists of more than 100 messages render only the visible part.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `showJumpLabel` | `boolean` | `false` | Shows text beside the jump arrow |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Tool view configuration |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-auto-scroll"]`. **Accessibility:** the list is a focusable region that you can scroll with the keyboard. It follows new text only while the user is near the end.

```tsx
import { Composer, MessageList, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function MessageListExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <Composer />
      <MessageList showJumpLabel />
    </OmniChatProvider>
  );
}
```

### MessageItem

One message with its text, reasoning, tools, surfaces and actions. Use it to build your own list. It renders nothing for an unknown ID.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `messageId` | `string` | Required | Message to show |
| `showJumpLabel` | `boolean` | `false` | Has no effect on a single message |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Tool view configuration |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-message"]` with the sender in `data-role`. The text sits in `oc-message-bubble`. **Accessibility:** each message is an `article` named "You" or "Assistant".

```tsx
import { Composer, MessageItem, OmniChatProvider, useChatStore } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

function LatestMessage() {
  const id = useChatStore(state => state.threadIndex[state.activeSessionId ?? ""]?.at(-1));
  return id ? <MessageItem messageId={id} /> : <p>No messages yet.</p>;
}

export function MessageItemExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <LatestMessage />
      <Composer />
    </OmniChatProvider>
  );
}
```

### ReasoningBlock

A collapsible block for the model's reasoning. It needs only `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | Reasoning message part | Required | `text`, `status` (`"thinking"` or `"complete"`), `startedAtMs`, `durationMs` |
| `className` | `string` | None | Class for the block |

**Styling:** the root is `[data-slot="oc-reasoning"]`. **Accessibility:** the header is a button with `aria-expanded`.

```tsx
import { ReasoningBlock } from "omnichatkit";
import { ThemeScope } from "omnichatkit/ui";

export function ReasoningBlockExample() {
  return (
    <ThemeScope>
      <ReasoningBlock part={{
        type: "reasoning", id: "thought", status: "complete", startedAtMs: 0, durationMs: 2400,
        text: "The 09:00 train is direct. The 08:40 train needs one change.",
      }} />
    </ThemeScope>
  );
}
```

### Composer

The message field with send, stop, attachment, voice and model controls. Enter sends and Shift+Enter adds a line.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `attachments` | `boolean` | On with `acceptedFileTypes` | Shows the file picker |
| `acceptedFileTypes` | `string \| readonly string[]` | None | MIME types, wildcards or extensions. An empty list disables uploads |
| `voiceInput` | `boolean \| ComponentType<VoiceInputProps>` | `false` | Pass `VoiceInput`, or `true` to use the `components.VoiceInput` slot |
| `showVoiceLabel` | `boolean` | `false` | Shows "Listening" in the voice button |
| `modelSelector` | `boolean \| ModelSelectorProps` | `false` | Shows the model picker. `true` loads `/api/models` |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-composer"]`. **Accessibility:** the field is labeled "Message". Send is disabled while there is nothing to send, and Stop replaces it during a reply.

```tsx
import { Composer, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ComposerExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <Composer classNames={{ composerInput: "trip-question" }} />
    </OmniChatProvider>
  );
}
```

### SessionManager

A searchable session list. Users can rename, pin, tag, archive and delete sessions, and undo a change.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `storage` | `SessionStorageAdapter` | None | Source of the sessions. Without it, only sessions in memory appear |
| `variant` | `"inline-drawer" \| "inline-sheet" \| "drawer" \| "sheet"` | `"inline-drawer"` | Panel style. Inline variants become a drawer below 768 px |
| `side` | `"left" \| "right"` | `"left"` | Side of the panel |
| `defaultOpen` | `boolean` | `true` for inline variants | Initial state |
| `slots` | `{ loading, empty, searchEmpty, error }` | Built-in text | Content for each state |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-session-manager"]` with `data-variant`, and each session is an `oc-session-row`. **Accessibility:** Ctrl+K or Command+K focuses the search, F2 renames and Delete deletes. If another device changed the session, the user can reload it or keep their version as a copy.

```tsx
import { ChatManager, OmniChatProvider, SessionManager } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createMemorySessionAdapter } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const storage = createMemorySessionAdapter();

export function SessionManagerExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <SessionManager storage={storage} variant="drawer" slots={{ empty: "Your trips will appear here." }} />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

### ModelSelector

A model picker with search and parameters. It can stand anywhere inside the provider. In the composer, use the `modelSelector` prop.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `modelsEndpoint` | `string` | None | URL of an [OpenAI-compatible model list](#choose-a-model). Times out after 10 seconds |
| `extraProperties` | `readonly ModelProperty[] \| (model) => readonly ModelProperty[]` | None | Extra choices as `{ key, label, options, showInTrigger }`. The value is sent as `forwardedProps[key]` |
| `switchPolicy` | `"immediate" \| "next-turn"` | `"immediate"` | `immediate` asks before it stops a reply. `next-turn` waits for the reply to finish |
| `renderTrigger` | `(model, open) => ReactNode` | Built-in | Content of the button |
| `renderModelItem` | `(model, selected) => ReactNode` | Built-in | Content of each model |
| `renderParameterControls` | `(controls: ModelControls) => ReactNode` | Built-in | Controls for the active model |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

Without `modelsEndpoint`, the button stays disabled until a session exists. **Styling:** the root is `[data-slot="oc-model-selector"]`. **Accessibility:** the list supports arrow keys, Home, End, Enter and Escape.

```tsx
import { ChatManager, ModelSelector, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ModelSelectorExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <ModelSelector modelsEndpoint="/api/models" extraProperties={[{
        key: "tone", label: "Tone", showInTrigger: true,
        options: [{ label: "Brief", value: "brief" }, { label: "Detailed", value: "detailed" }],
      }]} />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

### LayoutShell

The layout behind `OmniChat`. It places the chat, session list, canvas and your own content. It needs only `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | The chat |
| `mode` | `ChatDisplayMode` | `"embedded"` | [Layout mode](#choose-a-layout) |
| `dockPosition` | `"left" \| "right" \| "top" \| "bottom"` | `"bottom"` for drawers, else `"right"` | Side of the panel |
| `title` | `string` | `"Chat"` | Accessible name of the panel |
| `host` | `ReactNode` | None | Content beside an inline panel |
| `sessions` | `ReactNode` | None | Usually `SessionManager` |
| `canvas` | `ReactNode` | None | Content beside the chat. Pass `null` while you wait for it |
| `trigger` | `ReactElement` | Built-in button | Opens the panel |
| `open` | `boolean` | Uncontrolled | Controls the panel |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The panel opened or closed |
| `className` | `string` | None | Class for the layout |

In `embedded` mode, the chat and canvas are side by side from 1024 px and in tabs below that. **Styling:** the root is `[data-slot="oc-layout"]` with `data-mode`. **Accessibility:** modal panels trap focus, close with Escape and return focus to the trigger.

```tsx
import { ChatManager, LayoutShell, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function LayoutShellExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <LayoutShell title="Travel guide" canvas={<article><h2>Route</h2><p>Central to Bay Point.</p></article>}>
        <ChatManager />
      </LayoutShell>
    </OmniChatProvider>
  );
}
```

### A2UICanvas

Renders A2UI surfaces from a processor. The chat uses it for you. Use it directly to show a surface somewhere else, with only a `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `processor` | `A2UIMessageProcessor` | Required | Processor whose registry contains the catalogs |
| `mode` | `"inline" \| "docked" \| "modal" \| "tabs"` | `"inline"` | How to show the surface |
| `surfaceId` | `string` | Required, except in `tabs` | Surface to show |
| `surfaces` | `readonly { surfaceId, title }[]` | Required in `tabs` | Surfaces to show as tabs |
| `children` | `ReactNode` | Required in `docked` | Content beside the surface |
| `title` | `string` | `"Canvas"` | Accessible name |
| `trigger` | `ReactNode` | The title | Opens the `modal` mode |
| `open` | `boolean` | Uncontrolled | Controls the `modal` mode |
| `defaultOpen` | `boolean` | `false` | Initial state of the `modal` mode |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The modal opened or closed |
| `onReloadSurface` | `(surfaceId: string) => void \| Promise<void>` | None | Event. The user pressed Reload after a surface failed |

An unknown surface renders nothing. A surface without a root shows a skeleton. **Styling:** the root is `[data-slot="oc-canvas-inline"]`, or `oc-canvas-dock` in `docked` mode. **Accessibility:** the divider in `docked` mode is a keyboard slider from 25% to 75%.

```tsx
import { useState } from "react";
import { A2UICanvas } from "omnichatkit";
import { A2UIMessageProcessor, CatalogRegistry } from "omnichatkit/a2ui";
import { basicCatalog } from "omnichatkit/a2ui/catalog-basic";
import { ThemeScope } from "omnichatkit/ui";

function createTicket() {
  const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
  processor.process({ version: "1.0", createSurface: { surfaceId: "ticket", components: [
    { id: "root", component: "Card", child: "seat" },
    { id: "seat", component: "Text", text: "## Seat 12A" },
  ] } });
  return processor;
}

export function A2UICanvasExample() {
  const [processor] = useState(createTicket);
  return <ThemeScope><A2UICanvas processor={processor} surfaceId="ticket" /></ThemeScope>;
}
```

### ToolCallView

The standard view of one tool call: status, arguments, duration and result. It needs only `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `call` | `ToolCallRecord` | Required | The tool call |
| `title` | `string` | Tool name | Label for users |
| `defaultExpanded` | `boolean` | `true` | Shows the details at first |
| `showRawArguments` | `boolean` | `true` | Shows the arguments with a copy button |
| `showExecutionDuration` | `boolean` | `true` | Shows the time taken |
| `maxPreviewBytes` | `number` | `32768` | Largest argument preview |
| `processor` | `A2UIMessageProcessor` | From the provider | Renders surfaces in results |
| `resolveSurfaceId` | `(resourceUri: string) => string \| undefined` | None | Maps an MCP resource to a surface |

The view depends on the result. Text renders with basic formatting, an array of flat objects becomes a table, `{ kind: "diff", diff }` becomes a diff, A2UI messages become a surface, and anything else is a JSON tree. **Styling:** the root is `[data-slot="oc-tool"]` with the status in `data-state`. **Accessibility:** status changes are announced politely and errors as alerts.

```tsx
import { ToolCallView } from "omnichatkit";
import { ThemeScope } from "omnichatkit/ui";

export function ToolCallViewExample() {
  return (
    <ThemeScope>
      <ToolCallView title="Find departures" call={{
        id: "call-1", messageId: "reply-1", toolName: "find_departures", args: { from: "Central" },
        status: "output-available", durationMs: 340,
        output: [{ Departure: "08:10", Platform: 4 }, { Departure: "09:00", Platform: 6 }],
      }} />
    </ThemeScope>
  );
}
```

### ToolCallContainer

`ToolCallView` with custom renderers. It chooses `renderToolCall` first, then an exact name, the longest matching `prefix:*`, and `*`. Without a match it uses the standard view with your `slots`. **Styling:** the standard view keeps the `[data-slot="oc-tool"]` root. A custom renderer supplies its own markup and must be accessible.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `config` | `ToolCallCustomizationConfig` | None | `renderers`, `renderToolCall`, `slots` and `defaults` |
| `call` | `ToolCallRecord` | Required | The tool call |
| `title` | `string` | Tool name | Label for users |
| `defaultExpanded` | `boolean` | `true` | Shows the details at first |
| `showRawArguments` | `boolean` | `true` | Shows the arguments |
| `showExecutionDuration` | `boolean` | `true` | Shows the time taken |
| `maxPreviewBytes` | `number` | `32768` | Largest argument preview |
| `processor` | `A2UIMessageProcessor` | From the provider | Renders surfaces in results |
| `resolveSurfaceId` | `(resourceUri: string) => string \| undefined` | None | Maps an MCP resource to a surface |

The available slots are `Header`, `StatusBadge`, `ArgumentViewer`, `OutputViewer`, `ApprovalBar` and `GroupContainer`. Each receives `call`, `title`, `status`, `args`, `output` and, except for `StatusBadge` and `ApprovalBar`, the standard content as `children`. `GroupContainer` receives only `calls` and `children`.

```tsx
import { ToolCallContainer, type ToolCallCustomizationConfig } from "omnichatkit";
import { Badge, ThemeScope } from "omnichatkit/ui";

const config: ToolCallCustomizationConfig = {
  defaults: { showRawArguments: false },
  slots: { StatusBadge: ({ label }) => <Badge variant="success">{label}</Badge> },
};

export function ToolCallContainerExample() {
  return (
    <ThemeScope>
      <ToolCallContainer config={config} call={{
        id: "call-2", messageId: "reply-1", toolName: "check_platform", args: {},
        status: "output-available", output: "Board at **platform 6**.",
      }} />
    </ThemeScope>
  );
}
```

### ToolCallGroup

Shows several tool calls. Calls from the same message that ran at the same time share one collapsible group. It needs only `ThemeScope`. **Styling:** a group is an `[data-slot="oc-tool"]` with an `oc-tool-list` inside. **Accessibility:** the header is a button with `aria-expanded`, and its summary announces progress.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `calls` | `readonly ToolCallRecord[]` | Required | Calls in display order |
| `config` | `ToolCallCustomizationConfig` | None | Same as [`ToolCallContainer`](#toolcallcontainer) |
| `processor` | `A2UIMessageProcessor` | From the provider | Renders surfaces in results |
| `resolveSurfaceId` | `(resourceUri: string) => string \| undefined` | None | Maps an MCP resource to a surface |

```tsx
import { ToolCallGroup } from "omnichatkit";
import { ThemeScope } from "omnichatkit/ui";

export function ToolCallGroupExample() {
  return (
    <ThemeScope>
      <ToolCallGroup calls={[
        { id: "trains", messageId: "reply-1", toolName: "Trains", args: {}, startedAtMs: 0, durationMs: 300,
          status: "output-available", output: "Three departures" },
        { id: "fares", messageId: "reply-1", toolName: "Fares", args: {}, startedAtMs: 50, status: "executing" },
      ]} />
    </ThemeScope>
  );
}
```

### HITLInterruptBar

Lists tool calls that wait for a decision in the active session. The user can approve, edit the arguments, or reject with a reason. It has no props and renders nothing when there is no pending call. `ChatManager` already includes it.

**Styling:** each request is an `[data-slot="oc-review"]`. **Accessibility:** each request is a labeled group. An invalid edit shows an alert and keeps the text.

```tsx
import { Composer, HITLInterruptBar, MessageList, OmniChatProvider, useToolAction } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

function CancelTool() {
  useToolAction({
    name: "cancelBooking", description: "Cancel a booking", requiresApproval: true,
    parameters: { type: "object", properties: { booking: { type: "string" } }, required: ["booking"] },
    execute: ({ booking }) => "Cancelled " + String(booking),
  });
  return null;
}

export function HITLInterruptBarExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <CancelTool />
      <HITLInterruptBar />
      <MessageList />
      <Composer />
    </OmniChatProvider>
  );
}
```

### SurfaceErrorBoundary

Contains an error in an A2UI surface and offers **Reload surface**. `A2UICanvas` already uses it. **Styling:** the message is an `[data-slot="oc-surface-error"]`. **Accessibility:** the failure is announced as an alert.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Name shown in the message |
| `children` | `ReactNode` | Required | The surface |
| `onReload` | `() => void \| Promise<void>` | None | Event. Restores data before the surface renders again |
| `resetKey` | `unknown` | None | Clears the error when it changes |

```tsx
import { SurfaceErrorBoundary } from "omnichatkit";
import { ThemeScope } from "omnichatkit/ui";

export function SurfaceErrorBoundaryExample() {
  return (
    <ThemeScope>
      <SurfaceErrorBoundary title="Seat map"><p>Seat 12A is free.</p></SurfaceErrorBoundary>
    </ThemeScope>
  );
}
```

### MessageErrorBoundary

Contains an error in one message so that the rest of the conversation stays usable. The built-in list already uses it. **Styling:** the message is an `[data-slot="oc-message-error"]`. **Accessibility:** the failure is announced as an alert.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | The message |
| `resetKey` | `unknown` | None | Clears the error when it changes |

```tsx
import { MessageErrorBoundary } from "omnichatkit";
import { ThemeScope } from "omnichatkit/ui";

export function MessageErrorBoundaryExample() {
  return <ThemeScope><MessageErrorBoundary resetKey="reply-1"><p>Your train is on time.</p></MessageErrorBoundary></ThemeScope>;
}
```

### ToolCallErrorBoundary

Shows your `fallback` when a custom tool renderer fails. It adds no markup of its own, so styles and accessibility come from the fallback.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `fallback` | `ReactElement` | Required | Shown after an error |
| `children` | `ReactNode` | Required | The custom renderer |
| `resetKey` | `unknown` | None | Clears the error when it changes |

```tsx
import { ToolCallErrorBoundary } from "omnichatkit";
import { ThemeScope } from "omnichatkit/ui";

export function ToolCallErrorBoundaryExample() {
  return (
    <ThemeScope>
      <ToolCallErrorBoundary fallback={<p>Could not show this result.</p>}><p>Three departures found.</p></ToolCallErrorBoundary>
    </ThemeScope>
  );
}
```

## Hooks

Import these from `omnichatkit` and call them below `OmniChatProvider`.

| Hook | Returns |
| --- | --- |
| `useOmniChat()` | `{ store, transport, processor, registry, startStream, wrapStorage, urlPolicy }`. Does not re-render on store changes |
| `useChatStore(selector)` | The selected part of the [chat state](#core). Re-renders when it changes |
| `useSessions()` | `{ sessions, activeSessionId, activeSession, selectSession }` |
| `useModelSelection({ switchPolicy })` | `{ models, activeModel, activeModelId, parameters, negotiating, effective, registry, switchModel, setParameters }` |
| `useToolCalls(messageId?)` | Tool calls of the active session, or of one message |
| `useToolAction(definition)` | Nothing. Registers a [browser tool](#usetoolaction) |
| `useHITL()` | `{ pendingInterrupts, approve, reject, approveWithEditedArgs }`. Pass the tool call ID |
| `useA2UISurface(processor, surfaceId)` | `{ surface, dataModel }`, or `undefined`. Works without a provider |
| `useA2UICatalog(registry, catalogId?)` | The registered catalog, or `undefined`. Works without a provider |

`OmniChatContext` is the context behind `useOmniChat`. Read it when the provider is optional. `useAGUIAction` is a deprecated alias of `useToolAction`, and `useInterrupts` is an alias of `useHITL`.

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

Registers a tool while the component is mounted.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | Required | Unique tool name |
| `description` | `string` | The name | Tells the model when to use the tool |
| `parameters` | JSON Schema object or Standard Schema | Required | Validates the arguments before the tool runs |
| `inputSchema` | JSON Schema object | From `parameters` | Sent to the agent. Set it when `parameters` is a Standard Schema such as Zod |
| `requiresApproval` | `boolean` | `false` | Waits for the user's decision |
| `execute` | `(args, { signal, sessionId }) => JsonValue \| Promise<JsonValue>` | Required | Runs the tool. Stop work when `signal` aborts |

- JSON Schema support covers common keywords such as `type`, `enum`, `properties`, `required`, `items`, limits, `pattern` and `anyOf`. A call fails if the schema uses an unsupported keyword.
- If `execute` throws, the user sees "Tool execution failed." and the agent receives the status `output-error`. The error itself stays in the browser.
- One message can run up to 16 rounds of browser tools.

## UI primitives

Import these from `omnichatkit/ui`. They need [`ThemeScope`](#themescope) for their styles, and nothing else. Inside a chat, the provider already supplies it.

- Every primitive accepts the props of its HTML element, such as `className`, `id`, `onClick`, `aria-*` and `ref`. The tables list only what the library adds. Exceptions are noted.
- `asChild` renders your own element with the primitive's styles, behavior and ref. Pass exactly one child, such as a link in place of a button.
- The `data-slot` given for each primitive is a stable selector for your CSS.

### ThemeScope

Applies a theme to everything inside it. Themes can be nested.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `theme` | `"light" \| "dark" \| "high-contrast"` | `"light"` | Color theme. Other values throw |
| `seed` | `{ accentHue: number; accentChroma: number }` | Theme accent | Accent color |
| `style` | `CSSProperties` with CSS variables | None | Also accepts `--oc-*` variables |

**Slot:** `[data-omnichat-root][data-theme]`. `accentSeedStyle(seed)` returns the same accent as a `style` object for an element you render yourself.

```tsx
import { Button, Card, ThemeScope } from "omnichatkit/ui";

export function ThemeScopeExample() {
  return (
    <ThemeScope theme="dark" seed={{ accentHue: 155, accentChroma: 0.12 }}>
      <Card>
        <p>Platform 6 is boarding.</p>
        <Button>View seat</Button>
      </Card>
    </ThemeScope>
  );
}
```

### Button

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"primary" \| "outline" \| "borderless"` | `"primary"` | Visual weight |
| `asChild` | `boolean` | `false` | Renders your element instead |
| `children` | `ReactNode` | Required with `asChild` | Button text or icon. With `asChild`, exactly one element |

**Slot:** `oc-button`. **Accessibility:** the default `type` is `button`, so it does not submit a form unless you set `type="submit"`. Give an icon-only button an `aria-label`.

```tsx
import { Button, ThemeScope } from "omnichatkit/ui";

export function ButtonExample() {
  return (
    <ThemeScope>
      <Button onClick={() => { console.log("Saved"); }}>Save trip</Button>
      <Button variant="outline">Compare</Button>
      <Button variant="borderless" asChild><a href="#timetable">Timetable</a></Button>
    </ThemeScope>
  );
}
```

### Input

A native text field. **Slot:** `oc-input`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native, such as `onChange`. **Accessibility:** add a `label`, and set `aria-invalid` for errors.

```tsx
import { Input, ThemeScope } from "omnichatkit/ui";

export function InputExample() {
  return <ThemeScope><label>Destination <Input name="destination" placeholder="Kyoto" /></label></ThemeScope>;
}
```

### Textarea

A native multi-line field. **Slot:** `oc-textarea`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native, such as `onChange`. **Accessibility:** add a `label`.

```tsx
import { Textarea, ThemeScope } from "omnichatkit/ui";

export function TextareaExample() {
  return <ThemeScope><label>Travel notes <Textarea name="notes" rows={3} /></label></ThemeScope>;
}
```

### Select

A native select with `option` children. **Slot:** `oc-select`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native, such as `onChange`. **Accessibility:** add a `label`.

```tsx
import { Select, ThemeScope } from "omnichatkit/ui";

export function SelectExample() {
  return (
    <ThemeScope>
      <label>Class <Select name="class" defaultValue="standard">
        <option value="standard">Standard</option>
        <option value="first">First</option>
      </Select></label>
    </ThemeScope>
  );
}
```

### Checkbox

A native checkbox. **Slot:** `oc-checkbox`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native `onChange` with `event.target.checked`. **Accessibility:** add a `label`.

```tsx
import { Checkbox, ThemeScope } from "omnichatkit/ui";

export function CheckboxExample() {
  return <ThemeScope><label><Checkbox name="quiet" defaultChecked /> Quiet coach</label></ThemeScope>;
}
```

### Switch

A native checkbox that looks and is announced as a switch. **Slot:** `oc-switch`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native `onChange` with `event.target.checked`. **Accessibility:** has `role="switch"`. Add a `label`.

```tsx
import { useState } from "react";
import { Switch, ThemeScope } from "omnichatkit/ui";

export function SwitchExample() {
  const [alerts, setAlerts] = useState(true);
  return (
    <ThemeScope>
      <label><Switch checked={alerts} onChange={event => { setAlerts(event.target.checked); }} /> Delay alerts</label>
    </ThemeScope>
  );
}
```

### Slider

A native range field. **Slot:** `oc-slider`. Set `min`, `max` and `step` as usual.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Events:** native `onChange` with `event.target.valueAsNumber`. **Accessibility:** add a `label`.

```tsx
import { useState } from "react";
import { Slider, ThemeScope } from "omnichatkit/ui";

export function SliderExample() {
  const [budget, setBudget] = useState(60);
  return (
    <ThemeScope>
      <label>Budget: ${budget} <Slider min={20} max={200} step={10} value={budget}
        onChange={event => { setBudget(event.target.valueAsNumber); }} /></label>
    </ThemeScope>
  );
}
```

### Card

A surface for related content. Nested cards alternate their background.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-card`, with `data-elevation="base"` or `"raised"`. **Accessibility:** has no role. Use `asChild` with an `article` or `section` when it needs one.

```tsx
import { Card, ThemeScope } from "omnichatkit/ui";

export function CardExample() {
  return <ThemeScope><Card asChild><article><h3>Coastal Express</h3><p>Departs at 09:00.</p></article></Card></ThemeScope>;
}
```

### Badge

A short label.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"neutral" \| "accent" \| "success" \| "warning" \| "destructive"` | `"neutral"` | Color |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-badge`. **Accessibility:** the text must carry the meaning, not the color alone.

```tsx
import { Badge, ThemeScope } from "omnichatkit/ui";

export function BadgeExample() {
  return <ThemeScope><Badge variant="success">On time</Badge> <Badge variant="warning">Delayed</Badge></ThemeScope>;
}
```

### Alert

A message that needs attention.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"neutral" \| "accent" \| "success" \| "warning" \| "destructive"` | `"neutral"` | Color |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-alert`. **Accessibility:** has `role="alert"`, which interrupts screen readers. Set `role="status"` for messages that are not urgent.

```tsx
import { Alert, ThemeScope } from "omnichatkit/ui";

export function AlertExample() {
  return <ThemeScope><Alert variant="warning" role="status">Platform changed to 4.</Alert></ThemeScope>;
}
```

### Avatar

Holds an image and a fallback. Needs an [`AvatarImage`](#avatarimage), an [`AvatarFallback`](#avatarfallback), or both.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-avatar`.

```tsx
import { Avatar, AvatarFallback, ThemeScope } from "omnichatkit/ui";

export function AvatarExample() {
  return <ThemeScope><Avatar><AvatarFallback>RG</AvatarFallback></Avatar></ThemeScope>;
}
```

### AvatarImage

The image of an [`Avatar`](#avatar). It appears after it loads.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `alt` | `string` | Required | Text for the image. Use `""` when the name is next to it |
| `onLoadingStatusChange` | `(status) => void` | None | Event. `idle`, `loading`, `loaded` or `error` |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-avatar-image`.

```tsx
import { Avatar, AvatarFallback, AvatarImage, ThemeScope } from "omnichatkit/ui";

const portrait = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#dbe7ff"/><circle cx="20" cy="16" r="7" fill="#3b5bdb"/><path d="M6 40a14 14 0 0 1 28 0" fill="#3b5bdb"/></svg>');

export function AvatarImageExample() {
  return (
    <ThemeScope>
      <Avatar><AvatarImage src={portrait} alt="Rail guide" /><AvatarFallback>RG</AvatarFallback></Avatar>
    </ThemeScope>
  );
}
```

### AvatarFallback

Shown in an [`Avatar`](#avatar) while the image loads or when it fails.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `delayMs` | `number` | None | Wait before showing, to avoid a flash |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-avatar-fallback`.

```tsx
import { Avatar, AvatarFallback, AvatarImage, ThemeScope } from "omnichatkit/ui";

export function AvatarFallbackExample() {
  return (
    <ThemeScope>
      <Avatar>
        <AvatarImage src="data:image/png;base64,broken" alt="Rail guide" />
        <AvatarFallback delayMs={200}>RG</AvatarFallback>
      </Avatar>
    </ThemeScope>
  );
}
```

### Skeleton

A placeholder for content that is loading. Set its size with `style` or `className`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-skeleton`. **Accessibility:** always hidden from assistive technology. Announce loading on the parent.

```tsx
import { Skeleton, ThemeScope } from "omnichatkit/ui";

export function SkeletonExample() {
  return (
    <ThemeScope>
      <div role="status" aria-label="Loading departures" style={{ display: "grid", gap: 8 }}>
        <Skeleton style={{ width: "60%", height: 20 }} />
        <Skeleton style={{ height: 48 }} />
      </div>
    </ThemeScope>
  );
}
```

### Separator

A line between groups.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | Direction |
| `decorative` | `boolean` | `false` | Hides the line from assistive technology |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-separator`.

```tsx
import { Separator, ThemeScope } from "omnichatkit/ui";

export function SeparatorExample() {
  return <ThemeScope><p>Outbound: 09:00</p><Separator /><p>Return: 17:30</p></ThemeScope>;
}
```

### Toast

A temporary message. Without `open`, it shows at once and dismisses itself.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The toast closed |
| `duration` | `number` | `5000` | Milliseconds on screen. `0` keeps it open |
| `dismissLabel` | `string` | `"Dismiss notification"` | Name of the close button |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-toast`. You choose the position with CSS. **Accessibility:** has `role="status"`. The timer pauses while the pointer or focus is inside, and Escape closes it.

```tsx
import { useState } from "react";
import { Button, ThemeScope, Toast } from "omnichatkit/ui";

export function ToastExample() {
  const [open, setOpen] = useState(false);
  return (
    <ThemeScope>
      <Button onClick={() => { setOpen(true); }}>Save trip</Button>
      <Toast open={open} onOpenChange={setOpen}>Trip saved</Toast>
    </ThemeScope>
  );
}
```

### Dialog

A modal window. `Dialog`, `Sheet`, `Drawer` and `Popover` take only the props listed. The trigger is a plain browser button. Use `asChild` to supply a styled one, as in the example.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `asChild` | `boolean` | `false` | Uses your `trigger` element as the button |
| `title` | `string` | Required | Heading and accessible name |
| `description` | `string` | None | Text below the heading |
| `children` | `ReactNode` | None | Content |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `closeLabel` | `string` | `"Close"` | Name of the close button |
| `headerAction` | `ReactNode` | Close button | Replaces the close button |
| `className`, `style` | Standard | None | Applied to the panel |
| `ref` | `Ref<HTMLDialogElement>` | None | The panel |

**Slot:** `oc-dialog`. **Accessibility:** traps focus, closes with Escape or a click outside, and returns focus to the trigger.

```tsx
import { useState } from "react";
import { Button, Dialog, ThemeScope } from "omnichatkit/ui";

export function DialogExample() {
  const [open, setOpen] = useState(false);
  return (
    <ThemeScope>
      <Dialog asChild trigger={<Button variant="outline">Cancel trip</Button>} title="Cancel this trip?"
        description="Your seat will be released." open={open} onOpenChange={setOpen}>
        <Button onClick={() => { setOpen(false); }}>Cancel trip</Button>
      </Dialog>
    </ThemeScope>
  );
}
```

### Sheet

A modal panel on the left or right.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `side` | `"left" \| "right"` | `"right"` | Side of the screen |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `title` | `string` | Required | Heading and accessible name |
| `asChild`, `description`, `children`, `open`, `defaultOpen`, `onOpenChange`, `closeLabel`, `headerAction`, `className`, `style`, `ref` | Same as [`Dialog`](#dialog) | Same | Same |

**Slot:** `oc-sheet`. **Accessibility:** same as `Dialog`.

```tsx
import { Button, Sheet, ThemeScope } from "omnichatkit/ui";

export function SheetExample() {
  return (
    <ThemeScope>
      <Sheet asChild trigger={<Button variant="outline">Trip details</Button>} title="Trip details">
        <p>Central to Bay Point, 85 minutes.</p>
      </Sheet>
    </ThemeScope>
  );
}
```

### Drawer

A modal panel at the bottom. Users can drag its handle down to close it.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `title` | `string` | Required | Heading and accessible name |
| `asChild`, `description`, `children`, `open`, `defaultOpen`, `onOpenChange`, `closeLabel`, `headerAction`, `className`, `style`, `ref` | Same as [`Dialog`](#dialog) | Same | Same |

**Slot:** `oc-drawer`. **Accessibility:** same as `Dialog`. The drag handle is optional, and the close button and Escape do the same.

```tsx
import { Button, Drawer, ThemeScope } from "omnichatkit/ui";

export function DrawerExample() {
  return (
    <ThemeScope>
      <Drawer asChild trigger={<Button variant="outline">Filters</Button>} title="Filter departures">
        <p>Show direct trains only.</p>
      </Drawer>
    </ThemeScope>
  );
}
```

### Popover

A small panel beside its trigger. The page stays usable.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `align` | `"center" \| "end"` | `"center"` | Alignment with the trigger |
| `trigger` | `ReactNode` | Required | Content of the button that opens it |
| `title` | `string` | Required | Heading and accessible name |
| `ref` | `Ref<HTMLDivElement>` | None | The panel |
| `asChild`, `description`, `children`, `open`, `defaultOpen`, `onOpenChange`, `closeLabel`, `headerAction`, `className`, `style` | Same as [`Dialog`](#dialog) | Same | Same |

**Slot:** `oc-popover`. **Accessibility:** moves focus into the panel. Escape, a click outside or leaving with Tab closes it.

```tsx
import { Button, Popover, ThemeScope } from "omnichatkit/ui";

export function PopoverExample() {
  return (
    <ThemeScope>
      <Popover asChild trigger={<Button variant="outline">Fare rules</Button>} title="Fare rules">
        <p>Refundable until departure.</p>
      </Popover>
    </ThemeScope>
  );
}
```

### Tooltip

A short hint on hover or focus. Do not put essential information or controls in it.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Element that the hint describes |
| `asChild` | `boolean` | `false` | Uses your `trigger` element |
| `children` | `ReactNode` | None | The hint |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `className`, `style` | Standard | None | Applied to the hint |
| `ref` | `Ref<HTMLDivElement>` | None | The hint |

**Slot:** `oc-tooltip`. **Accessibility:** has `role="tooltip"` and describes the trigger. Escape closes it.

```tsx
import { Button, ThemeScope, Tooltip } from "omnichatkit/ui";

export function TooltipExample() {
  return (
    <ThemeScope>
      <Tooltip asChild trigger={<Button variant="outline">Platform 6</Button>}>
        Allow three minutes to walk there.
      </Tooltip>
    </ThemeScope>
  );
}
```

### DropdownMenu

A menu of actions.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button |
| `items` | `readonly CommandItem[]` | Required | `{ value, label, content?, icon?, disabled?, className? }` |
| `onSelect` | `(value: string) => void` | Required | Event. The user chose an item |
| `asChild` | `boolean` | `false` | Uses your `trigger` element |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `className`, `style` | Standard | None | Applied to the menu |
| `ref` | `Ref<HTMLDivElement>` | None | The menu |

**Slot:** `oc-dropdown-menu`. **Accessibility:** a `menu` with arrow keys, Home, End, Escape and type-ahead.

```tsx
import { useState } from "react";
import { DropdownMenu, ThemeScope } from "omnichatkit/ui";

export function DropdownMenuExample() {
  const [choice, setChoice] = useState("None");
  return (
    <ThemeScope>
      <DropdownMenu trigger="Trip actions" onSelect={setChoice} items={[
        { value: "Share", label: "Share" },
        { value: "Refund", label: "Request refund", disabled: true },
      ]} />
      <p>Last action: {choice}</p>
    </ThemeScope>
  );
}
```

### Command

A searchable list of actions.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | Required | Accessible name |
| `items` | `readonly CommandItem[]` | Required | `{ value, label, keywords?, content?, icon?, disabled?, className? }` |
| `onSelect` | `(value: string) => void` | Required | Event. The user chose an item |
| `placeholder` | `string` | None | Placeholder of the search field |
| `defaultActiveValue` | `string \| null` | First item | Item that is active at first |
| `empty` | `ReactNode` | `"No results"` | Shown when nothing matches |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-command`. **Accessibility:** a labeled search field and `listbox`. Arrow keys move and Enter selects.

```tsx
import { useState } from "react";
import { Command, ThemeScope } from "omnichatkit/ui";

export function CommandExample() {
  const [city, setCity] = useState("None");
  return (
    <ThemeScope>
      <Command label="Find a city" placeholder="Search cities" onSelect={setCity} items={[
        { value: "Kyoto", label: "Kyoto", keywords: ["Japan"] },
        { value: "Vienna", label: "Vienna", keywords: ["Austria"] },
      ]} />
      <p>Selected: {city}</p>
    </ThemeScope>
  );
}
```

### Tabs

Panels that share one area. All panels stay mounted, so they keep their state.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | Required | Accessible name of the tab list |
| `items` | `readonly TabItem[]` | Required | `{ value, title, content, disabled? }`. Values must be unique |
| `value` | `string` | Uncontrolled | Selected tab |
| `defaultValue` | `string` | First enabled tab | Initial tab |
| `onValueChange` | `(value: string) => void` | None | Event. The user chose a tab |
| `orientation` | `"horizontal" \| "vertical"` | `"horizontal"` | Direction of the tab list |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-tabs`. **Accessibility:** arrow keys, Home and End select a tab.

```tsx
import { Tabs, ThemeScope } from "omnichatkit/ui";

export function TabsExample() {
  return (
    <ThemeScope>
      <Tabs label="Trip" items={[
        { value: "outbound", title: "Outbound", content: <p>09:00 from Central.</p> },
        { value: "return", title: "Return", content: <p>17:30 from Bay Point.</p> },
      ]} />
    </ThemeScope>
  );
}
```

### Collapsible

A button that shows and hides content. The content stays mounted. It takes only the props listed.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | `ReactNode` | Required | Content of the button |
| `children` | `ReactNode` | None | Content to show or hide |
| `open` | `boolean` | Uncontrolled | Controls visibility |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. Opened or closed |
| `disabled` | `boolean` | `false` | Disables the button |
| `asChild` | `boolean` | `false` | Uses your `trigger` element |
| `className`, `style` | Standard | None | Applied to the content |
| `ref` | `Ref<HTMLButtonElement>` | None | The button |

**Slot:** `oc-collapsible` and `oc-collapsible-content`. **Accessibility:** the button has `aria-expanded`.

```tsx
import { Collapsible, ThemeScope } from "omnichatkit/ui";

export function CollapsibleExample() {
  return <ThemeScope><Collapsible trigger="Luggage rules"><p>Two bags per passenger.</p></Collapsible></ThemeScope>;
}
```

### ScrollArea

A scrolling area with styled scrollbars. Limit its size with `style` or `className`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `orientation` | `"vertical" \| "horizontal" \| "both"` | `"vertical"` | Scroll direction |
| `asChild` | `boolean` | `false` | Renders your element instead |

**Slot:** `oc-scroll-area`. **Accessibility:** can be focused and scrolled with the keyboard. Add an `aria-label`, which also makes it a `region`.

```tsx
import { ScrollArea, ThemeScope } from "omnichatkit/ui";

export function ScrollAreaExample() {
  return (
    <ThemeScope>
      <ScrollArea aria-label="Departures" style={{ maxHeight: 120 }}>
        {Array.from({ length: 12 }, (_, hour) => <p key={hour}>{hour + 8}:00 from platform {hour % 6 + 1}</p>)}
      </ScrollArea>
    </ThemeScope>
  );
}
```

### MarkdownView

Renders Markdown with tables, task lists and other GitHub extensions. HTML in the text is not rendered. The parser loads on first use, so wrap it in `Suspense`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `string` | Required | Markdown text |
| `streaming` | `boolean` | `false` | Set while text is being appended. Set it back to `false` at the end |

**Slot:** `oc-markdown-view`. **Accessibility:** headings keep the levels in the text, so choose levels that fit your page.

```tsx
import { Suspense } from "react";
import { MarkdownView, ThemeScope } from "omnichatkit/ui";

export function MarkdownViewExample() {
  return (
    <ThemeScope>
      <Suspense fallback={<p>Loading…</p>}>
        <MarkdownView>{"| Train | Platform |\n| --- | --- |\n| Coastal Express | **6** |"}</MarkdownView>
      </Suspense>
    </ThemeScope>
  );
}
```

### VoiceInput

A dictation button. In a chat, pass it to the [`voiceInput`](#add-voice-input) prop. It takes only the props listed.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `insertText` | `(transcript: string) => void` | Required | Event. Receives the recognized text |
| `showLabel` | `boolean` | `false` | Shows "Listening" beside the animation |
| `className` | `string` | None | Class for the control |

**Slot:** `oc-voice-input`. **Accessibility:** the button's name and a status message follow the recording state. Errors are announced.

```tsx
import { useState } from "react";
import { Input, ThemeScope, VoiceInput } from "omnichatkit/ui";

export function VoiceInputExample() {
  const [text, setText] = useState("");
  return (
    <ThemeScope>
      <label>Destination <Input value={text} onChange={event => { setText(event.target.value); }} /></label>
      <VoiceInput insertText={setText} showLabel />
    </ThemeScope>
  );
}
```

## Motion components

Import these from `omnichatkit/motion`.

### OmniMotionProvider

Sets the animation style for the components inside it. `OmniChatProvider` already includes one.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `preset` | `"fluid" \| "snappy" \| "minimal" \| "none"` | `"fluid"` | `fluid` and `snappy` use springs. `minimal` only fades. `none` turns motion off |
| `instanceId` | `string` | Generated | Separates layout animations of two chats |
| `reducedMotion` | `"user"` | `"user"` | Always follows the user's system setting |
| `children` | `ReactNode` | None | Your components |

`useOmniMotion()` returns `{ preset, reducedMotion, instanceId, tokens }` and throws outside the provider. `createMotionTokens(preset, reducedMotion)` returns the same tokens for use without React.

```tsx
import { OmniMotionProvider, useOmniMotion } from "omnichatkit/motion";

function Setting() {
  const { preset, reducedMotion } = useOmniMotion();
  return <p>{preset} motion{reducedMotion ? ", reduced by your system" : ""}</p>;
}

export function OmniMotionProviderExample() {
  return <OmniMotionProvider preset="snappy"><Setting /></OmniMotionProvider>;
}
```

### AutoScroll

Keeps growing content in view while the user is within 48 px of the end. Otherwise it shows a button that jumps to the latest content. Needs `ThemeScope` and `OmniMotionProvider`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `aria-label` | `string` | Required | Name of the scrolling region |
| `children` | `ReactNode` | Required | Content |
| `jumpLabel` | `string` | `"Jump to latest"` | Name of the jump button |
| `showJumpLabel` | `boolean` | `false` | Shows the name beside the arrow |
| `viewportRef` | `RefObject<HTMLDivElement \| null>` | None | The scrolling element |
| `className` | `string` | None | Class for the scrolling element. Use it to set the height |

**Slot:** `oc-auto-scroll`, `oc-viewport` and `oc-jump`. **Accessibility:** the content is a focusable region that you can scroll with the keyboard.

```tsx
import { useState } from "react";
import { AutoScroll, OmniMotionProvider } from "omnichatkit/motion";
import { Button, ThemeScope } from "omnichatkit/ui";

export function AutoScrollExample() {
  const [updates, setUpdates] = useState(["Train 214 departed"]);
  return (
    <ThemeScope>
      <OmniMotionProvider>
        <Button onClick={() => { setUpdates(items => [...items, `Update ${items.length}: on time`]); }}>Add update</Button>
        <AutoScroll aria-label="Live updates">{updates.map(text => <p key={text}>{text}</p>)}</AutoScroll>
      </OmniMotionProvider>
    </ThemeScope>
  );
}
```

### MotionAccordion

Animates content open and closed. You provide the button. The content stays mounted and cannot be reached while closed.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `open` | `boolean` | Required | Whether the content is visible |

It also accepts the props of a `div`. **Slot:** `oc-motion-accordion`. **Accessibility:** set `aria-expanded` and `aria-controls` on your button.

```tsx
import { useState } from "react";
import { MotionAccordion } from "omnichatkit/motion";
import { Button, ThemeScope } from "omnichatkit/ui";

export function MotionAccordionExample() {
  const [open, setOpen] = useState(true);
  return (
    <ThemeScope>
      <Button aria-expanded={open} aria-controls="stops" onClick={() => { setOpen(!open); }}>Stops</Button>
      <MotionAccordion open={open} id="stops"><p>Harbour, Bay Point, Lighthouse</p></MotionAccordion>
    </ThemeScope>
  );
}
```

### RunningStatus

An animated indicator with a label. Needs `ThemeScope` and `OmniMotionProvider`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | `"Running..."` | Visible text |

**Slot:** `oc-running`. **Accessibility:** has `role="status"`, so the label is announced.

```tsx
import { OmniMotionProvider, RunningStatus } from "omnichatkit/motion";
import { ThemeScope } from "omnichatkit/ui";

export function RunningStatusExample() {
  return <ThemeScope><OmniMotionProvider><RunningStatus label="Checking seats" /></OmniMotionProvider></ThemeScope>;
}
```

## A2UI Basic Catalog

These 18 components are what an agent can use without a custom catalog. Their catalog ID is `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`, which is also the default for a surface.

An agent refers to a component by name in the `component` field. The JSON examples below are complete messages that you can send as the `value` of an AG-UI `a2ui` event.

### Common fields

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `id` | `string` | Required | Unique within the surface. The entry point is `root` |
| `component` | `string` | Required | Component name |
| `weight` | `number` | None | Share of the free space in a parent `Row` or `Column` |
| `@accessibility` | Object | None | `label`, `description`, `hidden` and `live` (`off`, `polite` or `assertive`) |
| `@checks` | Array | None | `{ condition, message }` rules on buttons and inputs. A failed rule shows its message and disables a button |
| `@catalogId` | `string` | Surface catalog | Catalog of this component |
| `@metadata` | Object | None | Extension data. Not displayed |

In the tables, a dynamic type such as "dynamic string" accepts a plain value, a binding `{ "@path": "/city" }` or a function call `{ "@call": "formatString", "args": {…} }`. An input needs a binding to be editable. Inside a list template, a path without a leading slash refers to the current item.

### Basic functions

| Function | Arguments | Result |
| --- | --- | --- |
| `formatString` | `value` | Text with `${/path}` and `${name(arg: value)}` replaced |
| `formatNumber` | `value`, `decimals`, `grouping` | Number in the user's locale |
| `formatCurrency` | `value`, `currency`, `decimals`, `grouping` | Amount with an ISO currency code |
| `formatDate` | `value`, `format` | Date with a pattern such as `EEEE, d MMMM yyyy` or `h:mm a` |
| `pluralize` | `value`, `zero`, `one`, `two`, `few`, `many`, `other` | The text for a count |
| `required` | `value` | Check: not empty |
| `regex` | `value`, `pattern` | Check: matches. Patterns that could run too long are rejected |
| `length` | `value`, `min`, `max` | Check: length of text or a list |
| `numeric` | `value`, `min`, `max` | Check: number in range |
| `email` | `value` | Check: valid address |
| `and`, `or` | `values` | Combined condition |
| `not` | `value` | Opposite condition |
| `openUrl` | `url` | Opens an HTTP(S) page in a new tab. Only as a button's `functionCall` |
| `@index` | `offset` | Position of the current item in a list template |

### Use a Basic component in React

Agents normally choose these components, but you can also import them from `omnichatkit/a2ui/catalog-basic`. The props match the fields below, with these differences.

- Text, media and icon components work with only `ThemeScope`. Inputs and `Button` need `processor` and `surfaceId`.
- Layout components need `renderChild(id)`, which renders a child by ID.
- `Image`, `Video` and `AudioPlayer` also accept `urlPolicy(url)`, which returns `false` to block a source, and `allowSvg` for SVG data URLs. `Video` accepts `captions` as `{ url, language, label }`. `Row` and `Column` accept `gap` in pixels. `Modal` accepts `title` and `triggerAsChild`. An agent cannot set these.

```tsx
import { Icon, Text } from "omnichatkit/a2ui/catalog-basic";
import { ThemeScope } from "omnichatkit/ui";

export function BasicComponentsInReact() {
  return (
    <ThemeScope>
      <Icon name="locationOn" />
      <Text text="**Platform 6** is on your left." />
    </ThemeScope>
  );
}
```

### Style Basic components

Surfaces use the chat's theme. To change one component, target its slot. An agent cannot send styles.

| Component | Slot |
| --- | --- |
| `Text` | `oc-markdown-view` |
| `Image` | `oc-catalog-image` |
| `Row`, `Column` | `oc-row`, `oc-column` |
| `List` | `oc-scroll-area` |
| `Card` | `oc-card` |
| `Tabs` | `oc-tabs` |
| `Modal` | `oc-dialog` |
| `Divider` | `oc-separator` |
| `Button` | `oc-button` |
| `TextField`, `CheckBox`, `ChoicePicker`, `Slider`, `DateTimeInput` | `oc-field`, with `oc-field-error` for a failed check |

`Icon`, `Video` and `AudioPlayer` render plain `svg`, `video` and `audio` elements.

### BasicCatalogContext

A React context for components in a custom catalog. Inside a surface it holds `processor`, `surfaceId`, `surface`, `renderChild` and, in a list, `template`. Outside a surface it is `null`. See [Add a custom catalog](#add-a-custom-catalog).

`basicCatalog` is the catalog definition itself. Pass it to a `CatalogRegistry` when you use the [A2UI engine](#a2ui-engine) without `OmniChatProvider`.

### Text (A2UI)

Text with simple formatting.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | Dynamic string | Required | Text to show |
| `variant` | `"body" \| "caption"` | `"body"` | Normal or small text |

`text` supports headings up to level 5, bold, italic, code and strikethrough. Links, images and HTML appear as plain text.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "text-example",
    "components": [
      { "id": "root", "component": "Column", "children": ["title", "details"] },
      { "id": "title", "component": "Text", "text": "## Coastal Express" },
      { "id": "details", "component": "Text", "text": "Departs at **09:00**", "variant": "caption" }
    ]
  }
}
```

### Image (A2UI)

An image with a fixed shape.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | Dynamic string | Required | HTTP(S), relative or `data:image` address |
| `description` | Dynamic string | None | Alternative text |
| `variant` | `"icon" \| "avatar" \| "smallFeature" \| "mediumFeature" \| "largeFeature" \| "header"` | `"mediumFeature"` | Size and shape |
| `fit` | `"contain" \| "cover" \| "fill" \| "none" \| "scaleDown"` | `"fill"` | How the image fills the shape |

**Accessibility:** always send `description`, unless the image is decorative. A blocked or broken image is not shown. SVG data URLs are blocked by default.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "image-example",
    "components": [
      { "id": "root", "component": "Image", "url": "/media/dusk.png", "description": "Train crossing a viaduct at dusk", "variant": "mediumFeature", "fit": "cover" }
    ]
  }
}
```

### Icon (A2UI)

One of the built-in icons.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | Icon name, `{ "svgPath": "…" }` or a binding | Required | Icon to show |

Names: `accountCircle`, `add`, `arrowBack`, `arrowForward`, `attachFile`, `calendarToday`, `call`, `camera`, `check`, `close`, `delete`, `download`, `edit`, `event`, `error`, `fastForward`, `favorite`, `favoriteOff`, `folder`, `help`, `home`, `info`, `locationOn`, `lock`, `lockOpen`, `mail`, `menu`, `moreVert`, `moreHoriz`, `notificationsOff`, `notifications`, `pause`, `payment`, `person`, `phone`, `photo`, `play`, `print`, `refresh`, `rewind`, `search`, `send`, `settings`, `share`, `shoppingCart`, `skipNext`, `skipPrevious`, `star`, `starHalf`, `starOff`, `stop`, `upload`, `visibility`, `visibilityOff`, `volumeDown`, `volumeMute`, `volumeOff`, `volumeUp`, `warning`.

`svgPath` draws an SVG path in a 24 by 24 box. **Accessibility:** icons are hidden from assistive technology unless you set `@accessibility.label`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "icon-example",
    "components": [
      { "id": "root", "component": "Row", "children": ["icon", "label"], "align": "center" },
      { "id": "icon", "component": "Icon", "name": "locationOn" },
      { "id": "label", "component": "Text", "text": "Platform 6" }
    ]
  }
}
```

### Video (A2UI)

A video player with standard controls.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | Dynamic string | Required | HTTP(S), relative or `data:video` address |
| `posterUrl` | Dynamic string | None | Image shown before playback |

**Accessibility:** set `@accessibility.label`. Your app can add captions as described in [Use a Basic component in React](#use-a-basic-component-in-react).

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "video-example",
    "components": [
      { "id": "root", "component": "Video", "url": "/media/crossing.webm", "@accessibility": {"label": "Train crossing the viaduct"} }
    ]
  }
}
```

### AudioPlayer (A2UI)

An audio player with standard controls.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | Dynamic string | Required | HTTP(S), relative or `data:audio` address |
| `description` | Dynamic string | None | Title or summary, used as the accessible name |

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "audio-example",
    "components": [
      { "id": "root", "component": "AudioPlayer", "url": "/media/chime.wav", "description": "Departure chime" }
    ]
  }
}
```

### Row (A2UI)

Places children side by side.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | Array of IDs, or `{ componentId, path }` | Required | Children, or a template for each item of a list |
| `justify` | `"start" \| "center" \| "end" \| "stretch" \| "spaceBetween" \| "spaceAround" \| "spaceEvenly"` | `"start"` | Horizontal distribution |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"stretch"` | Vertical alignment |

A row does not wrap. Set `weight` on a child to let it grow. **Accessibility:** a `group`. Name it with `@accessibility.label` when it needs one.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "row-example",
    "components": [
      { "id": "root", "component": "Row", "children": ["from", "to"], "justify": "spaceBetween", "align": "center" },
      { "id": "from", "component": "Text", "text": "**Central** 09:00" },
      { "id": "to", "component": "Text", "text": "**Bay Point** 10:25" }
    ]
  }
}
```

### Column (A2UI)

Places children below each other.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | Array of IDs, or `{ componentId, path }` | Required | Children, or a template for each item of a list |
| `justify` | `"start" \| "center" \| "end" \| "stretch" \| "spaceBetween" \| "spaceAround" \| "spaceEvenly"` | `"start"` | Vertical distribution |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"stretch"` | Horizontal alignment |

**Accessibility:** a `group`. Name it with `@accessibility.label` when it needs one.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "column-example",
    "components": [
      { "id": "root", "component": "Column", "children": ["title", "time"], "align": "center" },
      { "id": "title", "component": "Text", "text": "### Bay Point" },
      { "id": "time", "component": "Text", "text": "Arrives at 10:25" }
    ]
  }
}
```

### List (A2UI)

A scrolling list. Use it for items that come from data.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | Array of IDs, or `{ componentId, path }` | Required | Children, or a template for each item of a list |
| `direction` | `"vertical" \| "horizontal"` | `"vertical"` | Scroll direction |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"stretch"` | Alignment across the list |

The list is up to 20 rem high. Above 100 items it renders only the visible part. **Accessibility:** a `list` named "List", unless you set `@accessibility.label`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "list-example",
    "dataModel": {"stops": [{"name": "Harbour"}, {"name": "Bay Point"}, {"name": "Lighthouse"}]},
    "components": [
      { "id": "root", "component": "List", "children": {"componentId": "stop", "path": "/stops"}, "@accessibility": {"label": "Stops"} },
      { "id": "stop", "component": "Text", "text": {"@path": "name"} }
    ]
  }
}
```

### Card (A2UI)

A surface around one child. Use a `Column` or `Row` as the child to show several components.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `child` | Component ID | Required | Content |

**Accessibility:** a `group`. Name it with `@accessibility.label` when it needs one.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "card-example",
    "components": [
      { "id": "root", "component": "Card", "child": "seat" },
      { "id": "seat", "component": "Text", "text": "Coach B, seat **12A**" }
    ]
  }
}
```

### Tabs (A2UI)

Panels that share one area.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `tabs` | Array of `{ title, child }` | Required | At least one tab. `title` is a dynamic string and `child` a component ID |

**Accessibility:** arrow keys, Home and End select a tab. The tab list is named "Tabs", unless you set `@accessibility.label`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "tabs-example",
    "components": [
      { "id": "root", "component": "Tabs", "tabs": [{"title": "Outbound", "child": "out"}, {"title": "Return", "child": "back"}] },
      { "id": "out", "component": "Text", "text": "09:00 from Central" },
      { "id": "back", "component": "Text", "text": "17:30 from Bay Point" }
    ]
  }
}
```

### Modal (A2UI)

Opens content in a dialog.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `trigger` | Component ID | Required | Component that opens the dialog. Use a `Button` |
| `content` | Component ID | Required | Content of the dialog |

**Accessibility:** traps focus, closes with Escape and returns focus to the trigger. The dialog is named "Details", unless you set `@accessibility.label`. A `Button` used as the trigger also runs its own action.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "modal-example",
    "components": [
      { "id": "root", "component": "Modal", "trigger": "open", "content": "rules" },
      { "id": "open", "component": "Button", "child": "label", "action": {"event": {"name": "viewRules"}} },
      { "id": "label", "component": "Text", "text": "Fare rules" },
      { "id": "rules", "component": "Text", "text": "Refundable until departure." }
    ]
  }
}
```

### Divider (A2UI)

A line between components.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `axis` | `"horizontal" \| "vertical"` | `"horizontal"` | Direction |

**Accessibility:** a `separator`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "divider-example",
    "components": [
      { "id": "root", "component": "Column", "children": ["out", "line", "back"] },
      { "id": "out", "component": "Text", "text": "Outbound: 09:00" },
      { "id": "line", "component": "Divider", "axis": "horizontal" },
      { "id": "back", "component": "Text", "text": "Return: 17:30" }
    ]
  }
}
```

### Button (A2UI)

Sends an event to the agent or runs a function.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `child` | Component ID | Required | Label, usually a `Text` |
| `action` | `{ event }` or `{ functionCall }` | Required | What the button does |
| `variant` | `"default" \| "primary" \| "borderless"` | `"default"` | Visual weight |

An `event` has a `name`, and optionally a `userMessage` and a `context` object. Bindings in `context` are resolved before it is sent. A `functionCall` runs in the browser, for example `openUrl`.

**Accessibility:** the button shows a busy state while the action runs, and an error if it fails. A failed rule in `@checks` disables it. For an icon-only button, set `@accessibility.label`.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "button-example",
    "dataModel": {"seat": "12A"},
    "components": [
      { "id": "root", "component": "Button", "child": "label", "variant": "primary", "action": {"event": {"name": "reserveSeat", "context": {"seat": {"@path": "/seat"}}}} },
      { "id": "label", "component": "Text", "text": "Reserve seat" }
    ]
  }
}
```

### TextField (A2UI)

A text field.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | Dynamic string | Required | Visible label |
| `value` | Dynamic string | Required | Bind it to the data model |
| `placeholder` | Dynamic string | None | Example text |
| `variant` | `"shortText" \| "longText" \| "number" \| "obscured"` | `"shortText"` | `longText` has several lines and `obscured` hides the text |

All variants store a string, including `number`. **Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "text-field-example",
    "dataModel": {"email": "traveler@example.com"},
    "components": [
      { "id": "root", "component": "TextField", "label": "Email", "value": {"@path": "/email"}, "placeholder": "you@example.com", "@checks": [{"condition": {"@call": "email", "args": {"value": {"@path": "/email"}}}, "message": "Enter a valid email address"}] }
    ]
  }
}
```

### CheckBox (A2UI)

One checkbox.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | Dynamic string | Required | Text beside the box |
| `value` | Dynamic boolean | Required | Bind it to the data model |

**Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "check-box-example",
    "dataModel": {"quiet": true},
    "components": [
      { "id": "root", "component": "CheckBox", "label": "Quiet coach", "value": {"@path": "/quiet"} }
    ]
  }
}
```

### ChoicePicker (A2UI)

One or more choices from a list.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `options` | Array of `{ label, value }` | Required | Choices. `label` is a dynamic string |
| `value` | Dynamic string list | Required | Selected values. Always an array, also for a single choice |
| `label` | Dynamic string | `"Choices"` | Name of the group |
| `variant` | `"mutuallyExclusive" \| "multipleSelection"` | `"mutuallyExclusive"` | One choice or several |
| `displayStyle` | `"checkbox" \| "chips"` | `"checkbox"` | Appearance |
| `filterable` | `boolean` | `false` | Adds a search field |

**Accessibility:** the group is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "choice-example",
    "dataModel": {"class": ["standard"]},
    "components": [
      { "id": "root", "component": "ChoicePicker", "label": "Class", "value": {"@path": "/class"}, "displayStyle": "chips", "options": [{"label": "Standard", "value": "standard"}, {"label": "First", "value": "first"}] }
    ]
  }
}
```

### Slider (A2UI)

A number in a range.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | Dynamic number | Required | Bind it to the data model |
| `max` | `number` | Required | Largest value |
| `min` | `number` | `0` | Smallest value |
| `steps` | `integer` | None | Number of equal steps. Without it, any value is allowed |
| `label` | Dynamic string | `"Value"` | Visible label |

**Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "slider-example",
    "dataModel": {"budget": 60},
    "components": [
      { "id": "root", "component": "Column", "children": ["budget", "shown"] },
      { "id": "budget", "component": "Slider", "label": "Budget", "min": 20, "max": 200, "steps": 18, "value": {"@path": "/budget"} },
      { "id": "shown", "component": "Text", "text": {"@call": "formatCurrency", "args": {"value": {"@path": "/budget"}, "currency": "USD", "decimals": 0}} }
    ]
  }
}
```

### DateTimeInput (A2UI)

A date, a time or both. Enable at least one, or nothing is shown.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | Dynamic string | Required | ISO 8601 value. Use an empty string when there is none |
| `enableDate` | `boolean` | `false` | Lets the user choose a date |
| `enableTime` | `boolean` | `false` | Lets the user choose a time |
| `min` | Dynamic string | None | Earliest value, such as `2027-01-01`, `09:00:00Z` or `2027-01-01T09:00:00Z` |
| `max` | Dynamic string | None | Latest value, in the same formats |
| `label` | Dynamic string | By type | `Date`, `Time` or `Date and time` |

A fixed `min` or `max` with a time needs seconds and an offset. Otherwise the surface rejects the component. A UTC offset in the value is kept. The time is not converted to the user's time zone. **Accessibility:** the field is labeled by `label`. Messages from `@checks` appear below it and are announced.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "date-example",
    "dataModel": {"departure": "2027-03-14T09:00"},
    "components": [
      { "id": "root", "component": "DateTimeInput", "label": "Departure", "value": {"@path": "/departure"}, "enableDate": true, "enableTime": true, "min": "2027-01-01T00:00:00Z" }
    ]
  }
}
```

## A2UI engine

`omnichatkit/a2ui` works without React and without a chat. The chat components use it for you. Use it directly to render surfaces from another source, or to validate messages on your server.

| Export | Use |
| --- | --- |
| `A2UIMessageProcessor` | Applies messages and holds the surfaces |
| `CatalogRegistry` | Holds catalogs. `register`, `get`, `subscribe` and `getRendererCapabilities` |
| `defineCatalog(definition)` | Checks and freezes a custom catalog |
| `SurfaceDataModel` | Observable data of one surface. `read`, `update`, `subscribe` and `getSnapshot` |
| `readDataModel(model, path)`, `updateDataModel(model, { path, value })` | Read or copy plain data with a JSON Pointer |
| `evaluateDynamic`, `evaluateBasicFunction`, `evaluateCheckRule` | Resolve a binding, a function call or a check |
| `parseFormatString(source)` | Splits a `formatString` template into parts |
| `coerceDynamicBoolean(value)` | Applies the A2UI rules for true and false |
| `decodeLiteralKeys(value)` | Turns escaped `@@` keys back into literal `@` keys |
| `sanitizeMediaUrl(value, { allowSvg })` | Returns a safe media address, or `null` |
| `validateSafePortableRegex(pattern, input)` | Throws if a pattern is unsafe or not portable |
| `isA2UIIdentifier(value)` | Checks a component or function name |
| `basicCatalogId` | ID of the Basic Catalog |

`processor.process(message)` returns `false` for an invalid message and leaves the surface unchanged. `dispatchAction` sends an action. Call `dispose()` when you no longer need the processor.

| `A2UIMessageProcessor` option | Default | Description |
| --- | --- | --- |
| `registry` | Basic Catalog functions only | Catalogs to render |
| `transport` | None | Receives actions through `sendProtocolEnvelope` |
| `onMessage` | None | Receives outgoing messages when there is no `transport` |
| `resolveFunction` | None | Finds custom functions when there is no `registry` |
| `functionTimeoutMs` | `30000` | Limit for a function call |
| `maxComponentsPerSurface` | `2000` | Largest surface |
| `maxDataModelBytes`, `maxDepth` | 2 MiB, `32` | Limits of the data model |
| `agentCapabilities`, `includeInlineCatalogs` | None, `false` | Controls whether actions include catalog definitions |
| `onWarning` | None | Reports a child that is not defined yet |
| `telemetry` | None | Receives [message timings and rejections](#observe-and-change-requests) |

The validators return `true` or `false` and narrow the type. After a failure, `errors` describes each problem.

```ts
import { validateAgentToRenderer } from "omnichatkit/a2ui";

export function check(message: unknown) {
  if (validateAgentToRenderer(message)) return message;
  const problems = validateAgentToRenderer.errors?.map(error => `${error.instancePath} ${error.message ?? error.keyword}`);
  throw new TypeError(problems?.join("; ") ?? "Invalid A2UI message");
}
```

| Validators | Check |
| --- | --- |
| `validateAgentToRenderer`, `validateRendererToAgent` | Complete messages in each direction |
| `validateBasicCatalog`, `validateBasicComponent`, `validateBasicFunction` | Basic Catalog content |
| `validateSurface`, `validateComponentCommon`, `validateComponentId`, `validateChild`, `validateChildList` | Surfaces and component structure |
| `validateAction`, `validateCheckable`, `validateCheckRule`, `validateAccessibilityAttributes`, `validateExtensions` | Shared fields |
| `validateDataBinding`, `validateDynamicString`, `validateDynamicNumber`, `validateDynamicBoolean`, `validateDynamicStringList`, `validateDynamicValue` | Dynamic values |
| `validateFunctionCall`, `validateFunctionCommon`, `validateFunctionResponse`, `validateIndexSystemFunction`, `validateCallId` | Function calls |
| `validateAgentCapabilities`, `validateRendererCapabilities`, `validateRendererDataModel` | Capabilities and shared data |

## Core

`omnichatkit/core` has no React dependency.

| Export | Use |
| --- | --- |
| `createOmniChatStore({ instanceId, models, rehydrate, telemetry })` | Creates a store with `getState`, `subscribe`, `dispatch`, `selectSession`, `startStream` and `stopStream` |
| `getActiveThread(state, sessionId?)` | Messages on the active branch |
| `getSiblingInfo(state, messageId)` | Position among alternative versions |
| `editMessage`, `regenerateFrom`, `switchBranch` | Return a new state with a changed branch |
| `reduceOmniChatState(state, action)`, `reduceToolCall(call, event)` | The reducers behind the store |
| `createMemorySessionAdapter()`, `createApiSessionAdapter(options)`, `createDisabledSessionAdapter()` | [Session storage](#save-sessions) |
| `createSessionController({ adapter, generateTitle })` | Creates, switches, saves, retries and forks sessions without the UI |
| `defaultSessionTitle(text)` | Title from the first message, up to 48 characters |
| `exportSession(snapshot, "json" \| "markdown")` | Exports a conversation as text |
| `createModelRegistry(models)`, `createModelController(options)` | Look up and switch models |
| `StreamFrameRouter`, `ReasoningExtractor` | Batch stream events and separate reasoning from text |
| `ResumableStreamError(cursor)` | Throw from a stream source to reconnect after `cursor`. The store retries three times |
| `createTelemetry(sink)` | Fills in the optional methods of a sink |

`createApiSessionAdapter` accepts `baseUrl` (required), `headers`, `fetch` and `timeoutMs` (15000).

The most useful parts of the state are:

| Field | Content |
| --- | --- |
| `activeSessionId`, `sessionsById`, `sessionOrder` | Sessions |
| `messagesById`, `threadIndex` | Messages, and the message IDs of each active branch |
| `toolCallsById`, `pendingInterrupts` | Tool calls and approvals |
| `models` | `registry`, `activeModelId`, `parameters` and `negotiating` |
| `stream` | `status` (`idle`, `connecting`, `streaming`, `reconnecting` or `error`), `activeMessageId` and `lastError` |

```ts
import { createMemorySessionAdapter, createSessionController, exportSession } from "omnichatkit/core";

export async function exportFirstQuestion(question: string) {
  const sessions = createSessionController({ adapter: createMemorySessionAdapter() });
  await sessions.createSession();
  await sessions.submitPrompt(question);
  const { session, messages } = sessions.getState();
  if (!session) throw new Error("Missing session");
  return exportSession({ session, messages }, "markdown");
}
```
