# Sessions, models and input

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Persist and sync conversations across reloads, offer model discovery and reasoning controls, enable modality-gated file attachments, and add browser voice dictation.

## Contents

- [Save sessions](#save-sessions)
- [Save surfaces and tool results](#save-surfaces-and-tool-results)
- [Place the session list yourself](#place-the-session-list-yourself)
- [Name sessions automatically](#name-sessions-automatically)
- [Choose a model](#choose-a-model)
- [Accept attachments](#accept-attachments)
- [Add voice input](#add-voice-input)

## Save sessions

`OmniChat` keeps no history across conversations by default. Set `sessionStorage` to display the session list and save each turn. A wide chat shows the list as a [sidebar](02-layouts-and-theming.md#use-the-sidebar), and a small one as a dropdown.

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

The built-in API adapter (`createApiSessionAdapter` from `omnichatkit/core`) expects the following REST routes under `baseUrl`. Every response body is JSON.

| Request | Response |
| --- | --- |
| `GET ?limit&query&archived&tag&cursor` | `{ sessions, nextCursor }` |
| `POST` with an `Idempotency-Key` header | The new `SessionRecord` |
| `GET /:id` | A `SessionSnapshot`, or 404 |
| `PATCH /:id` | The updated `SessionRecord` |
| `DELETE /:id` | Any successful status |
| `POST /:id/messages` with `{ messages }` | A new version, or 204 |
| `PATCH /:id/surfaces` with `{ surfaces, removedIds }` | 204. Used only with [`saveSurfaces`](#save-surfaces-and-tool-results) |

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

- Send an `ETag` header with each session and reject a stale write with status `412` when its `If-Match` header is out of date. The UI prompts the user to reload the latest session or keep their version as a forked copy.
- The adapter retries status `429` and `503` three times, after 500, 1000 and 2000 ms.
- The store keeps the messages of the five most recent sessions in an LRU memory cache and rehydrates older sessions through the adapter when selected.
- A failed save displays "Could not save this conversation." with a **Retry** button while keeping the reply on screen.

## Save surfaces and tool results

A reopened chat can show its [A2UI surfaces](05-a2ui-surfaces.md) and tool cards as the user left them. A form keeps what was typed into it, and its buttons still reach your agent.

Tool cards need no setup. For surfaces, it depends on the storage:

| Storage | What you do |
| --- | --- |
| `{ mode: "memory" }` | Nothing |
| `createApiSessionAdapter` | Add the `PATCH /:id/surfaces` route to your server, then set `saveSurfaces: true` |
| Your own `SessionStorageAdapter` | Add the optional method `saveSurfaces(sessionId, { surfaces, removedIds })` |

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createApiSessionAdapter } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessions = createApiSessionAdapter({ baseUrl: "/api/sessions", saveSurfaces: true });

export function ChatWithSavedForms() {
  return <OmniChat transport={transport} sessionStorage={sessions} />;
}
```

Each request holds only the surfaces that changed, and the IDs of those that the agent deleted:

```json
{
  "surfaces": [
    {
      "surfaceId": "trip-form",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
      "sendDataModel": false,
      "dataModel": { "name": "Rosa" },
      "componentsById": {
        "root": { "id": "root", "component": "TextField", "label": "Name", "value": { "@path": "/name" } }
      }
    }
  ],
  "removedIds": ["old-form"]
}
```

On your server:

- Store each surface under its chat **and** its `surfaceId`, because agents often use the same ID in several chats. Replace the surface that is already there.
- Delete the surfaces in `removedIds`, and ignore IDs that you do not have.
- Do not change the session's `ETag`. The next message would otherwise be rejected with status `412`.
- Return all surfaces of the chat as `surfaces` in `GET /:id`. Loading them needs no setting.

What to expect:

- Surfaces are saved after each reply, one second after the last change, and when the user leaves the tab. If two devices change the same surface, the last change wins.
- If saving fails, "Could not save this conversation." appears with a **Retry** button. The user can keep writing.
- Password fields (`TextField` with `"variant": "obscured"`) are saved empty. A password field in your own catalog is not recognized, so clear its value in [`onBeforePersistSurfaces`](06-customization-and-headless.md#mask-saved-text).
- Each tool call is saved with its arguments and result in the `call` field of its message part. Servers that store message parts as JSON need no change.
- Reopening a chat never runs a tool or asks for approval again. A tool call that had not finished has no card.
- A surface that can no longer be drawn, for example because its catalog was removed, is left out.
- Chats saved before version 1.4.0 have no saved surfaces or tool cards.

## Place the session list yourself

Put the parts of the chat anywhere in your own page. Set `sessionStorage` on `OmniChatProvider`, and `ChatManager` saves each turn while `SessionManager` lists and reopens the chats.

```tsx
import { ChatManager, OmniChatProvider, SessionControls, SessionManager } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { createApiSessionAdapter } from "omnichatkit/core";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = createApiSessionAdapter({ baseUrl: "/api/sessions" });

export function TripPage() {
  return (
    <OmniChatProvider config={{ transport, sessionStorage }}>
      <header style={{ display: "flex", justifyContent: "space-between" }}>
        <h2>Trips</h2>
        <SessionControls />
      </header>
      <div style={{ display: "flex", height: "min(36rem, 80dvh)" }}>
        <SessionManager />
        <ChatManager fill />
      </div>
    </OmniChatProvider>
  );
}
```

`SessionControls` holds the New chat and Sessions icons. It finds the `SessionManager` of the same provider, which then hides its own button and its own **New chat**. `fill` makes `ChatManager` fill the rest of the container, which needs a height. Set the width of each part with its own [`className` or `style`](02-layouts-and-theming.md#set-sizes-borders-and-classes), such as `<SessionManager style={{ width: "20rem" }} />`. The list only uses it while it is open.

| You want | Set |
| --- | --- |
| A list beside the chat that opens as a dropdown in a container under 768 px | Nothing. This is the default |
| A list that is always open in your own sidebar, tab or page, at any width | `variant="panel"` on `SessionManager` |
| Your own button instead of the icon | `open` and `onOpenChange` on `SessionManager`. Choosing a chat calls `onOpenChange(false)`, unless the list sits beside the chat |

> [!NOTE]
> If your code already saves turns with `storage.appendMessages`, keep passing `storage` to `SessionManager` and leave `sessionStorage` out. Using both saves each turn twice.

## Name sessions automatically

A new session is titled with the first 48 characters of the user's first message. Set `generateTitle` on `OmniChat`, or in the `config` of `OmniChatProvider`, to replace that with a short title after the first reply. It needs `sessionStorage`, and is off by default because it sends one extra request for each new chat.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

export function ChatWithTitles() {
  return <OmniChat transport={transport} sessionStorage={sessionStorage} generateTitle />;
}
```

`true` sends this prompt to your agent, followed by up to 2,000 characters of the user's first message. The agent's reply is not included:

```text
Write a title for this conversation in 3 to 6 words, in the user's language.
Name the topic, not the action. No quotes, no emoji, no full stop.
Return only the title.
```

- The request uses the chat's transport, model and middleware, on its own thread. Its `threadId` starts with `title_`, so your server can send it straight to a model and skip tools and chat history. The user never sees the request.
- With MCP, the request calls the same tool as the chat. Pass a function instead if that tool cannot write a title.
- The first message stays as the title if the request fails, takes longer than 60 seconds, or returns nothing or more than 80 characters. A failure records the `chat.session.title_error` metric.
- A first message with only attachments keeps the title "New chat".
- A title changed by the user, your server or `onBeforePersist` is kept.

To write titles another way, pass a function that returns one. An empty string keeps the current title.

```tsx
import { OmniChat, type SessionTitleGenerator } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

const generateTitle: SessionTitleGenerator = async ({ prompt, signal }) => {
  const response = await fetch("/api/title", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
    signal,
  });
  if (!response.ok) throw new Error("Title request failed: " + String(response.status));
  return response.text();
};

export function ChatWithOwnTitles() {
  return <OmniChat transport={transport} sessionStorage={sessionStorage} generateTitle={generateTitle} />;
}
```

## Choose a model

There are two ways to offer models. In both, the selected model is forwarded to your endpoint as `forwardedProps.modelId`, together with its active parameters.

To load models dynamically from your server, set `modelSelector`. Passing `true` requests `GET /api/models` when the user opens the picker.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatWithModels() {
  return <OmniChat transport={transport} modelSelector={{ modelsEndpoint: "/api/models" }} />;
}
```

The endpoint returns the OpenAI model list format. Only `id` is required for each entry. Adding `reasoning.allowed_options` surfaces a reasoning effort control with those options.

```json
{
  "data": [
    { "id": "guide-large", "owned_by": "Example", "reasoning": { "allowed_options": ["low", "medium", "high"], "default": "medium" } },
    { "id": "guide-small", "owned_by": "Example" }
  ],
  "defaultModel": "guide-small"
}
```

To define the model list statically in code, pass `models`. Use this when you want to declare supported modalities, tool calling, A2UI catalog IDs, or default parameters up front.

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

Use `mapReasoning(effort, modelId)` on `OmniChat` or `ChatManager` to translate the selected effort into provider-specific request fields. It runs on send, edit and regenerate, including non-streaming turns. The session keeps the original selection. Without a mapper, the transport receives `reasoningEffort` unchanged; when no effort is selected, the mapper is skipped.

For example, for a backend that expects a boolean for Gemma and effort levels for other models, pass this callback as `mapReasoning`:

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

Reasoning text renders in a collapsible "Thought" block. It comes from the adapter's structured reasoning events, or from inline text delimited by `<think>` and `</think>`. Set `showReasoningAfterGeneration={false}` to hide the block once the reply completes.

## Accept attachments

Set `acceptedFileTypes` to display the file picker. The active model must also list a matching value in `modalities`. Without a model that accepts files, images, audio or video, the attachment control stays hidden.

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
- The A2A and MCP adapters send text only, so the file picker does not appear when using them.
- Files are read in the browser and sent inside the request body. The server proxy rejects bodies above 2 MiB unless you raise `maxBodyBytes`.

## Add voice input

Import `VoiceInput` separately from `omnichatkit/ui` and pass it via `voiceInput`. Keeping it separate keeps speech-recognition code out of your bundle when you do not use it.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { VoiceInput } from "omnichatkit/ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function VoiceChat() {
  return <OmniChat transport={transport} voiceInput={VoiceInput} showVoiceLabel />;
}
```

`VoiceInput` uses the browser's Web Speech API and appends recognized transcripts to the composer. The browser may send audio to its own speech recognition service. In browsers without support, pressing the button announces a fallback message.

## Related guides

- [Customization, middleware and headless usage](06-customization-and-headless.md)
- [Transport adapters](07-adapters.md)
- [Chat components reference](10-chat-components.md)
- [UI primitives reference](12-ui-primitives.md)
