# Customization, middleware and headless usage

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Add your brand and text with props, build a completely custom UI over the OmniChatKit store and hooks, override individual slots or classes inside the built-in components, observe requests with middleware and OpenTelemetry sinks, and redact private data before persistence.

## Contents

- [Add your brand and text](#add-your-brand-and-text)
- [Build a headless chat](#build-a-headless-chat)
- [Replace parts of the chat](#replace-parts-of-the-chat)
- [Observe and change requests](#observe-and-change-requests)
- [Mask saved text](#mask-saved-text)

## Add your brand and text

Set these props on `OmniChat`. All of them are optional, and a chat that sets none keeps its default look.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { Avatar, AvatarFallback, Button } from "omnichatkit/ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function RailAssistant() {
  return (
    <OmniChat
      transport={transport}
      display="floating"
      title="Rail assistant"
      subtitle="Usually replies in seconds"
      icon={<img src="/logo.svg" alt="" />}
      headerActions={<Button variant="borderless" onClick={() => { location.assign("/help"); }}>Help</Button>}
      welcome={{ title: "How can I help you?", description: "Ask about trains, seats or fares." }}
      suggestions={["Find a train", { label: "Book a seat", prompt: "Reserve two seats for tomorrow" }]}
      placeholder="Ask about trains…"
      disclaimer={<>AI can make mistakes. <a href="/terms">Terms</a></>}
      assistantName="Rail assistant"
      assistantAvatar={<Avatar><AvatarFallback>RA</AvatarFallback></Avatar>}
      userName="Sam"
    />
  );
}
```

| Prop | What it does |
| --- | --- |
| `title`, `subtitle`, `headerActions` | Fill the [header](02-layouts-and-theming.md#set-up-the-header) |
| `icon` | Your logo in the header, on the built-in open button and on the welcome screen. It is decorative, because `title` names the chat |
| `welcome` | Replaces "Start a conversation" in an empty chat |
| `suggestions` | Starter prompts above the message field. Selecting one sends it at once, with any attached files. They show only while the chat and the field are empty, and not for models without text input |
| `placeholder` | Hint in the message field. Models without text input show "Attach a file" instead |
| `disclaimer` | Small print below the message field. It can contain links |
| `assistantName`, `userName` | Names above messages and in screen reader labels. User messages have no name line until you set `userName` or `userAvatar` |
| `assistantAvatar`, `userAvatar` | Decorative images beside the names |
| `a2uiSurfaceTitle` | [Names A2UI surfaces](05-a2ui-surfaces.md#render-a2ui-surfaces) in tabs and dialogs |

In a layout you build yourself, pass the same props to the part that shows them. [`ChatManager`](10-chat-components.md#chatmanager) takes the welcome text, prompts, placeholder, disclaimer, names and avatars. [`LayoutShell`](10-chat-components.md#layoutshell) takes the header props for its panels. [`SessionControls`](10-chat-components.md#sessioncontrols) adds the New chat and Sessions icons to a header of your own.

If a prop does not go far enough, [replace the part](#replace-parts-of-the-chat). `EmptyState`, `MessageAvatar`, `MessageHeader` and `ComposerInput` take precedence over the matching props.

## Build a headless chat

`OmniChatProvider` does not require `ChatManager`. This component appends its own messages, starts a stream via `useOmniChat`, and renders the reply directly from `useChatStore`:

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

`startStream` runs registered browser tools and applies A2UI messages just as `ChatManager` does. Outside React, `createOmniChatStore` from `omnichatkit/core` provides the same vanilla store. Pass that external store to `OmniChatProvider` to share state across unmounts or external widgets:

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

## Replace parts of the chat

Pass `components` to replace a UI slot and `classNames` to attach extra classes to specific parts. Both props work on `OmniChat` as well as on individual manager components.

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

> [!TIP]
> Define slot components at module scope (or memoize them) rather than inline during render. Creating a new function identity on every render causes React to remount the slot and lose its internal state.

| Area | `components` keys |
| --- | --- |
| Header | `NewChatButton`, `SessionsButton`, `FullscreenButton` |
| Chat | `ChatHeader`, `EmptyState`, `MessageList`, `MessageItem` |
| Message | `MessageAvatar`, `MessageHeader`, `MessageText`, `ReasoningBlock`, `ToolActivity`, `Attachment`, `MessageActions`, `EditButton`, `CopyButton` |
| Composer | `Composer`, `Suggestion`, `ComposerInput`, `ComposerToolbar`, `AttachButton`, `VoiceInput`, `SendButton`, `StopButton` |
| Sessions | `SessionToolbar`, `SessionSearch`, `SessionItem`, `SessionActions`, `SessionLoading`, `SessionEmpty`, `SessionSearchEmpty`, `SessionError` |
| Models | `ModelSelector`, `ModelTrigger`, `ModelItem`, `ParameterControls` |

`classNames` uses the same slot names in lower camel case, such as `messageText`. It also accepts `panel`, `header`, `suggestions`, `disclaimer`, `chatManager`, `attachments`, `sessionManager`, `sessionPanel`, `sessionList`, `sessionRow`, `modelPanel`, `modelSearch` and `modelSwitch`. `panel` is the [window of a floating chat, drawer or sheet](02-layouts-and-theming.md#set-sizes-borders-and-classes).

To style the component itself, use `className` and `style`. `A2UICanvas` has its own `classNames`: `tabList`, `tab` and `tabPanel` in `tabs` mode, `pane` and `handle` in `docked` mode.

Use `a2uiClassNames` for the cards and forms that agents send. Its keys are Basic Catalog components, such as `{ Card: "trip-card", TextField: { input: "trip-input" } }`. See [Style Basic components](14-a2ui-basic-catalog.md#style-basic-components).

Forward `className` and any interactive props your control receives (`onClick`, `disabled`, etc.), and keep either visible text or an `aria-label` on buttons. `SessionsButton` and `FullscreenButton` must also forward their `ref`, because the dropdown and keyboard focus return to that button.

## Observe and change requests

Lifecycle middleware runs sequentially. Return a value to transform the input, return nothing to observe it, or throw to halt the operation.

| Hook | Runs |
| --- | --- |
| `onBeforeSend(request)` | Before each request |
| `onBeforePersist(input)` | Before `{ session }` or `{ messages }` is written to session storage |
| `onBeforePersistSurfaces(surfaces)` | Before changed [A2UI surfaces](03-sessions-and-models.md#save-surfaces-and-tool-results) are written to session storage |
| `onStreamChunk(event)` | For each event from the adapter |
| `onToolInvoke(call)` | Once for each tool call |
| `onA2UIAction(action)` | Before an A2UI action is sent |
| `onError(error)` | When a request, event or hook fails. A failed save calls it only if one of the two persist hooks failed |

A `TelemetrySink` receives OpenTelemetry-compatible spans, metrics and immutable audit records. Audit records cover HITL approvals, rejections, edited arguments, client tool runs, A2UI actions, and links opened by surfaces via `openUrl`. Each audit record contains a SHA-256 `payloadHash` rather than raw user payloads. A tool execution or A2UI action is aborted if its audit record fails.

| Metric | Measures |
| --- | --- |
| `chat.stream.ttft_ms`, `chat.stream.tokens_per_sec` | Time to the first token and speed of a reply |
| `chat.stream.cleanup_error` | Connections that failed to close |
| `chat.session.title_error` | [Session titles](03-sessions-and-models.md#name-sessions-automatically) that could not be generated or saved |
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

## Mask saved text

Use `onBeforePersist` to redact sensitive data before it reaches session storage. The hook receives either `{ messages }` or `{ session }`. Mask both because a new session derives its default title from the first user prompt, and a generated title can repeat parts of it. If the hook throws, nothing is written and the user can retry.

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

- Messages can also contain sensitive data in reasoning, tool, and attachment parts—mask every part type your application uses. A `tool-call` part holds the tool's arguments and result in `call`. Without `call`, the tool card is missing when the chat is opened again.
- The active in-memory chat keeps the original text until the session reloads from storage. To redact what the agent receives over the wire, use `onBeforeSend`.
- With `sessionStorage` on `OmniChat` or `OmniChatProvider`, every write goes through `onBeforePersist`. `SessionManager` applies it to its own writes. If you persist turns yourself, wrap your adapter with `useOmniChat().wrapStorage(storage)` and write through the wrapped adapter.

A2UI surfaces hold what users type into forms, so they have a hook of their own. Password fields of the Basic Catalog are already empty. Leave a surface out of the result to keep it out of storage.

```tsx
import { OmniChat, type OmniChatMiddleware } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

const middleware: OmniChatMiddleware[] = [{
  onBeforePersistSurfaces: surfaces => surfaces
    .filter(({ surfaceId }) => surfaceId !== "payment")
    .map(surface => "passport" in surface.dataModel
      ? { ...surface, dataModel: { ...surface.dataModel, passport: "" } }
      : surface),
}];

export function MaskedFormsChat() {
  return <OmniChat transport={transport} sessionStorage={sessionStorage} middleware={middleware} />;
}
```

## Related guides

- [React hooks reference](11-hooks.md)
- [Core and A2UI engine reference](15-core-and-a2ui-engine.md)
- [Layouts and theming](02-layouts-and-theming.md)
- [Sessions, models and input](03-sessions-and-models.md)
