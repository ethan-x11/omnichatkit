# Chat components reference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Complete prop, styling, accessibility, and usage reference for all 19 React components exported from `omnichatkit`.

## Contents

- [Chat components](#chat-components)
  - [OmniChat](#omnichat)
  - [OmniChatProvider](#omnichatprovider)
  - [ChatManager](#chatmanager)
  - [MessageList](#messagelist)
  - [MessageItem](#messageitem)
  - [ReasoningBlock](#reasoningblock)
  - [Composer](#composer)
  - [SessionManager](#sessionmanager)
  - [SessionControls](#sessioncontrols)
  - [ModelSelector](#modelselector)
  - [LayoutShell](#layoutshell)
  - [A2UICanvas](#a2uicanvas)
  - [ToolCallView](#toolcallview)
  - [ToolCallContainer](#toolcallcontainer)
  - [ToolCallGroup](#toolcallgroup)
  - [HITLInterruptBar](#hitlinterruptbar)
  - [SurfaceErrorBoundary](#surfaceerrorboundary)
  - [MessageErrorBoundary](#messageerrorboundary)
  - [ToolCallErrorBoundary](#toolcallerrorboundary)

## Chat components

Import these components from `omnichatkit`. All of them except `OmniChat` require `OmniChatProvider`, unless the component section explicitly notes that `ThemeScope` alone is sufficient.

Several manager components share these two customization props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `components` | `Partial<OmniChatSlotComponents>` | None | [Replaces parts](06-customization-and-headless.md#replace-parts-of-the-chat) |
| `classNames` | `Partial<OmniChatClassNames>` | None | Adds classes to parts |

### OmniChat

A complete all-in-one chat facade with layout, sessions, model selection, tools and A2UI. It creates its own `OmniChatProvider`, so do not wrap it in another one.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `transport` | `TransportAdapter` | Required | Connection to your agent. See [Adapters](07-adapters.md#adapters) |
| `display` | `ChatDisplayMode` | `"embedded"` | [Layout mode](02-layouts-and-theming.md#choose-a-layout) |
| `dockPosition` | `"left" \| "right" \| "top" \| "bottom"` | By mode | Side for panels |
| `title` | `string` | `"Chat"` | Header text and accessible name of the chat |
| `subtitle` | `ReactNode` | None | Second line of the [header](02-layouts-and-theming.md#set-up-the-header) |
| `icon` | `ReactNode` | None | Logo in the header, on the built-in open button and on the welcome screen |
| `headerActions` | `ReactNode` | None | Buttons or links in the header |
| `showHeader` | `boolean` | On with `subtitle`, `icon` or `headerActions` | Shows the header of an `embedded` chat. Panels always show theirs |
| `showNewChat` | `boolean` | `true` | Shows the [New chat icon](02-layouts-and-theming.md#set-up-the-header) in the header. The sidebar always has **New chat** |
| `showFullscreen` | `boolean` | `true` | Shows the [Full screen icon](02-layouts-and-theming.md#set-up-the-header) in the header |
| `welcome` | `{ title?: ReactNode; description?: ReactNode }` | "Start a conversation" | Text of an empty chat |
| `suggestions` | `readonly (string \| { label: string; prompt: string })[]` | None | [Starter prompts](06-customization-and-headless.md#add-your-brand-and-text) while the chat and the field are empty |
| `placeholder` | `string` | `"Write a message…"` | Hint in the empty message field |
| `disclaimer` | `ReactNode` | None | Small print below the message field |
| `assistantName` | `string` | `"Assistant"` | Name above replies and in screen reader labels |
| `userName` | `string` | None | Name above user messages. Screen readers hear "You" without it |
| `assistantAvatar`, `userAvatar` | `ReactNode` | None | Decorative images beside the names |
| `host` | `ReactNode` | None | Content beside an inline panel |
| `trigger` | `ReactElement` | Built-in button | Button that opens a panel. It must accept a ref and props |
| `open` | `boolean` | Uncontrolled | Controls whether the panel is open |
| `defaultOpen` | `boolean` | `false` | Initial state when uncontrolled |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The panel opened or closed |
| `sessionStorage` | `SessionStorageAdapter \| { mode: "disabled" \| "memory" }` | Disabled | [Session storage](03-sessions-and-models.md#save-sessions) |
| `sessionVariant` | `"inline-drawer" \| "inline-sheet" \| "drawer" \| "sheet" \| "none"` | `"inline-drawer"` with storage, else `"none"` | Style of the session list. Both inline values give a wide chat its [sidebar](02-layouts-and-theming.md#use-the-sidebar) |
| `generateTitle` | `boolean \| SessionTitleGenerator` | `false` | [Names a saved chat](03-sessions-and-models.md#name-sessions-automatically) after its first reply |
| `models` | `readonly ModelDefinition[]` | None | Models defined in code |
| `defaultModelId` | `string` | None | Model for a new chat. Throws if it is not in `models` |
| `modelSelector` | `boolean \| ModelSelectorProps` | `false` | Shows the [model picker](#modelselector) in the composer |
| `theme` | `Theme \| ThemeConfig` | `"light"` | [Theme](02-layouts-and-theming.md#theming), or `{ mode, seed }` |
| `motionPreset` | `"fluid" \| "snappy" \| "minimal" \| "none"` | `"fluid"` | Animation style |
| `streaming` | `boolean` | `true` | `false` shows complete replies only |
| `mapReasoning` | `(effort, modelId) => Record<string, JsonValue>` | None | Maps the selected effort to provider request fields |
| `attachments` | `boolean` | On with `acceptedFileTypes` | Shows the file picker |
| `acceptedFileTypes` | `string \| readonly string[]` | None | MIME types, wildcards or extensions |
| `voiceInput` | `boolean \| ComponentType<VoiceInputProps>` | `false` | Pass [`VoiceInput`](12-ui-primitives.md#voiceinput) |
| `showVoiceLabel` | `boolean` | `false` | Shows "Listening" in the voice button |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolRenderers` | `ToolRendererRegistry` | None | Renderers by tool name |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Full [tool view configuration](#toolcallcontainer). Takes precedence over `toolRenderers` |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showJumpLabel` | `boolean` | `false` | Shows text beside the jump arrow |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `a2ui` | `{ toolName?: string; identifier?: string }` | None | [Tool result to render as a surface](05-a2ui-surfaces.md#display-a-tool-result-as-a2ui) |
| `a2uiCatalogs` | `readonly CatalogDefinition[]` | None | [Custom catalogs](05-a2ui-surfaces.md#add-a-custom-catalog) |
| `a2uiCanvasMode` | `"inline" \| "docked" \| "modal" \| "tabs"` | `"inline"` | Where surfaces appear |
| `showSurfaces` | `boolean` | `true` | `false` leaves A2UI surfaces out of the conversation. A `docked` or `tabs` canvas still shows them |
| `a2uiSurfaceTitle` | `(surfaceId: string) => string` | Surface ID in tabs, else "Canvas" | Names surfaces in tabs and dialogs and while they load |
| `a2uiClassNames` | `A2UIClassNames` | None | [Classes for Basic Catalog components](14-a2ui-basic-catalog.md#style-basic-components) |
| `middleware` | `readonly OmniChatMiddleware[]` | None | [Request hooks](06-customization-and-headless.md#observe-and-change-requests) |
| `urlPolicy` | `UrlPolicy` | None | [Limits links and media](05-a2ui-surfaces.md#limit-links-and-media) in surfaces |
| `telemetry` | `TelemetrySink` | None | Spans, metrics and audit records |
| `components` | `Partial<OmniChatSlotComponents>` | None | Replacement parts |
| `className`, `style` | `string`, `CSSProperties` | None | [Classes and styles for the outermost element](02-layouts-and-theming.md#set-sizes-borders-and-classes) |
| `classNames` | `Partial<OmniChatClassNames>` | None | Classes for parts. `panel` is the open window, drawer or sheet |
| `ref` | `Ref<HTMLDivElement>` | None | Root element of the layout |

**Styling:** the outermost element is `[data-omnichat-root]`, and the layout inside it is `[data-slot="oc-omni-chat"]`, with `data-full` while an embedded chat fills the window. The header is `oc-layout-heading` with `oc-brand-icon`, `oc-layout-titles`, `oc-header-actions` and `oc-header-controls`. **Accessibility:** new replies and errors are announced, panels trap and restore focus, and all actions work from the keyboard.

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

Owns one isolated chat runtime: its store, transport, A2UI processor, client tools, theme and motion settings.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `config` | `OmniChatConfig` | Required | Settings, listed below |
| `store` | `OmniChatStore` | Created internally | Your own store from `createOmniChatStore`. It survives an unmount |
| `className`, `style` | `string`, `CSSProperties` | None | [Classes and styles for the element around your components](02-layouts-and-theming.md#set-sizes-borders-and-classes) |
| `children` | `ReactNode` | None | Chat parts and your components |

| `config` field | Type | Default | Description |
| --- | --- | --- | --- |
| `transport` | `TransportAdapter` | Required | Connection to your agent |
| `models` | `readonly ModelDefinition[]` | None | Available models |
| `sessionStorage` | `SessionStorageAdapter \| { mode: "disabled" \| "memory" }` | Disabled | Saves each turn of `ChatManager` and fills `SessionManager`. See [Place the session list yourself](03-sessions-and-models.md#place-the-session-list-yourself) |
| `generateTitle` | `boolean \| SessionTitleGenerator` | `false` | [Names a saved chat](03-sessions-and-models.md#name-sessions-automatically) after its first reply |
| `rehydrate` | `(sessionId) => Promise<{ messages } \| null>` | Reads `sessionStorage` | Loads messages of a session that is no longer in memory |
| `telemetry` | `TelemetrySink` | None | Spans, metrics and audit records |
| `instanceId` | `string` | Generated | Stable name for this chat |
| `theme`, `seed` | See [`ThemeScope`](12-ui-primitives.md#themescope) | `"light"` | Theme and accent |
| `motionPreset` | `MotionPreset` | `"fluid"` | Animation style |
| `a2uiCatalogs` | `readonly CatalogDefinition[]` | None | Custom catalogs |
| `a2uiClassNames` | `A2UIClassNames` | None | [Classes for Basic Catalog components](14-a2ui-basic-catalog.md#style-basic-components) |
| `middleware` | `readonly OmniChatMiddleware[]` | None | Request hooks |
| `urlPolicy` | `UrlPolicy` | None | [Limits links and media](05-a2ui-surfaces.md#limit-links-and-media) in surfaces |

`models` and `rehydrate` apply when the store is created. Use a new React `key` to start again with different values. The provider renders a `ThemeScope`, so its element is `[data-omnichat-root]`.

```tsx
import { ChatManager, OmniChatProvider, SessionManager } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

export function ProviderExample() {
  return (
    <OmniChatProvider config={{ transport, theme: "dark", sessionStorage }}>
      <SessionManager variant="sheet" />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

Without `sessionStorage`, turns are not saved. To save them with your own code instead, call `storage.create` and `storage.appendMessages` when a turn ends and pass `storage` to `SessionManager` and `rehydrate`. Wrap the adapter with [`wrapStorage`](06-customization-and-headless.md#mask-saved-text) first if you use `onBeforePersist`. Your own code can also save [tool calls and surfaces](15-core-and-a2ui-engine.md#save-with-your-own-code).

### ChatManager

The message list, pending approvals and composer combined in one component.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `fill` | `boolean` | `false` | Fills its container, which needs a height. The messages scroll, and the message field stays at the bottom |
| `welcome` | `{ title?: ReactNode; description?: ReactNode }` | "Start a conversation" | Text of an empty chat |
| `suggestions` | `readonly (string \| { label: string; prompt: string })[]` | None | [Starter prompts](06-customization-and-headless.md#add-your-brand-and-text) while the chat and the field are empty |
| `placeholder` | `string` | `"Write a message…"` | Hint in the empty message field |
| `disclaimer` | `ReactNode` | None | Small print below the message field |
| `assistantName` | `string` | `"Assistant"` | Name above replies and in screen reader labels |
| `userName` | `string` | None | Name above user messages. Screen readers hear "You" without it |
| `assistantAvatar`, `userAvatar` | `ReactNode` | None | Decorative images beside the names |
| `streaming` | `boolean` | `true` | `false` shows complete replies only |
| `mapReasoning` | `(effort, modelId) => Record<string, JsonValue>` | None | Maps the selected effort to provider request fields |
| `a2ui` | `{ toolName?: string; identifier?: string }` | None | [Tool result to render as a surface](05-a2ui-surfaces.md#display-a-tool-result-as-a2ui) |
| `showSurfaces` | `boolean` | `true` | `false` leaves A2UI surfaces out of the conversation. Show them in [your own canvas](05-a2ui-surfaces.md#render-a2ui-surfaces) |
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
| `className`, `style` | `string`, `CSSProperties` | None | [Classes and styles for the whole chat](02-layouts-and-theming.md#set-sizes-borders-and-classes) |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-chat-manager"]`, and the small print is `oc-disclaimer`. **Accessibility:** a hidden status region announces when a reply starts, finishes or fails.

```tsx
import { ChatManager, OmniChatProvider } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function ChatManagerExample() {
  return (
    <OmniChatProvider config={{ transport }}>
      <div style={{ height: "min(36rem, 80dvh)" }}>
        <ChatManager fill showToolCalls={false} showEditLabel />
      </div>
    </OmniChatProvider>
  );
}
```

### MessageList

The messages of the active session, with non-fighting automatic scrolling. Lists exceeding 100 messages automatically virtualize to render only the visible window plus overscan.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `welcome` | `{ title?: ReactNode; description?: ReactNode }` | "Start a conversation" | Text of an empty chat |
| `assistantName` | `string` | `"Assistant"` | Name above replies and in screen reader labels |
| `userName` | `string` | None | Name above user messages. Screen readers hear "You" without it |
| `assistantAvatar`, `userAvatar` | `ReactNode` | None | Decorative images beside the names |
| `showJumpLabel` | `boolean` | `false` | Shows text beside the jump arrow |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Tool view configuration |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `showSurfaces` | `boolean` | `true` | `false` leaves A2UI surfaces out |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-auto-scroll"]`, and an empty chat is `oc-empty-chat`. **Accessibility:** the list is a focusable region that you can scroll with the keyboard. It follows new text only while the user is near the end.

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

One message with its text, reasoning, tools, surfaces and branch actions. Use it to build your own list. It renders nothing for an unknown ID.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `messageId` | `string` | Required | Message to show |
| `assistantName` | `string` | `"Assistant"` | Name above replies and in screen reader labels |
| `userName` | `string` | None | Name above user messages. Screen readers hear "You" without it |
| `assistantAvatar`, `userAvatar` | `ReactNode` | None | Decorative images beside the names |
| `showJumpLabel` | `boolean` | `false` | Has no effect on a single message |
| `showReasoningAfterGeneration` | `boolean` | `true` | Keeps the reasoning block after a reply |
| `showToolCalls` | `boolean` | `true` | Shows tool activity |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Tool view configuration |
| `showEditLabel` | `boolean` | `false` | Shows "Edit" beside the pencil |
| `showSurfaces` | `boolean` | `true` | `false` leaves A2UI surfaces out |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-message"]` with the sender in `data-role`. The text sits in `oc-message-bubble`, and an avatar in `oc-message-avatar`. **Accessibility:** each message is an `article` named "You" or "Assistant", or with the name you set.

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

One line with the time the model thought, such as "Thought for 4 s", that opens its reasoning notes. While the model thinks, the line shows its latest thought. Needs only `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | Reasoning message part | Required | `text`, `status` (`"thinking"` or `"complete"`), `startedAtMs`, `durationMs` |
| `className` | `string` | None | Class for the block |

**Styling:** the root is `[data-slot="oc-reasoning"]` with the status in `data-state`. **Accessibility:** the header is a button with `aria-expanded`.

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

The message field with send, stop, attachment, voice and model controls. Enter sends and Shift+Enter inserts a newline.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `suggestions` | `readonly (string \| { label: string; prompt: string })[]` | None | [Starter prompts](06-customization-and-headless.md#add-your-brand-and-text) while the chat and the field are empty |
| `placeholder` | `string` | `"Write a message…"` | Hint in the empty message field |
| `attachments` | `boolean` | On with `acceptedFileTypes` | Shows the file picker |
| `acceptedFileTypes` | `string \| readonly string[]` | None | MIME types, wildcards or extensions. An empty list disables uploads |
| `voiceInput` | `boolean \| ComponentType<VoiceInputProps>` | `false` | Pass `VoiceInput`, or `true` to use the `components.VoiceInput` slot |
| `showVoiceLabel` | `boolean` | `false` | Shows "Listening" in the voice button |
| `modelSelector` | `boolean \| ModelSelectorProps` | `false` | Shows the model picker. `true` loads `/api/models` |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

**Styling:** the root is `[data-slot="oc-composer"]`. Starter prompts sit before it in `oc-suggestions`. **Accessibility:** the field is labeled "Message". Send is disabled while there is nothing to send, and Stop replaces it during a reply.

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

A searchable session list with inline rename, pin, tag, archive, delete undo toast, and ETag `412` conflict resolution.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `storage` | `SessionStorageAdapter` | The provider's `sessionStorage` | Source of the sessions. Without either, only sessions in memory appear |
| `variant` | `"inline-drawer" \| "inline-sheet" \| "drawer" \| "sheet" \| "panel"` | `"inline-drawer"` | The inline variants sit beside the chat, and open as a dropdown in a container under 768 px. `panel` fills a place of your own at any width and is always open |
| `side` | `"left" \| "right"` | `"left"` | Side of a `drawer` or `sheet` |
| `defaultOpen` | `boolean` | `true` beside the chat | Initial state |
| `open` | `boolean` | Uncontrolled | Opens the list from your own button. The list then has no button. In a container under 768 px it opens as a drawer |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The list opened or closed. Also called with `false` after a chat is chosen, unless the list sits beside the chat |
| `slots` | `{ loading, empty, searchEmpty, error }` | Built-in text | Content for each state |
| `className`, `style` | `string`, `CSSProperties` | None | [Classes and styles for the column of the list](02-layouts-and-theming.md#set-sizes-borders-and-classes) |
| `components`, `classNames` | See [above](#chat-components) | None | Customization |

The list has its own Sessions icon unless you use `open`, `variant="panel"` or [`SessionControls`](#sessioncontrols). **Styling:** the root is `[data-slot="oc-session-manager"]` with `data-variant` and `data-open`, and each session is an `oc-session-row`. The dropdown is `oc-session-popup`. The sidebar of `OmniChat` has `data-variant="sidebar"`, with `oc-sidebar-heading` and `oc-sidebar-label` inside. **Accessibility:** Ctrl+K or Command+K focuses the search, F2 renames and Delete deletes. If another device changed the session, the user can reload it or keep their version as a copy.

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

### SessionControls

New chat and Sessions icons for a header of your own. Place it anywhere in the same provider as `SessionManager`, which then hides its own button and its own **New chat**. Without a `SessionManager`, only New chat shows.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `showNewChat` | `boolean` | `true` | `false` leaves **New chat** in the session list |
| `className` | `string` | None | Class for the group of icons |
| `components`, `classNames` | See [above](#chat-components) | None | `NewChatButton` and `SessionsButton`, with the classes `newChatButton` and `sessionsButton` |

**Styling:** the root is `[data-slot="oc-session-controls"]`. **Accessibility:** the icons are named "New chat" and "Sessions". New chat has `aria-disabled` while the chat is already empty. Escape closes the dropdown and returns focus to its icon.

```tsx
import { ChatManager, OmniChatProvider, SessionControls, SessionManager } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });
const sessionStorage = { mode: "memory" } as const;

export function SessionControlsExample() {
  return (
    <OmniChatProvider config={{ transport, sessionStorage }}>
      <SessionControls />
      <SessionManager variant="inline-sheet" />
      <ChatManager />
    </OmniChatProvider>
  );
}
```

### ModelSelector

A searchable model picker with parameter controls. Mount it anywhere inside `OmniChatProvider`, or enable it inside the composer via `modelSelector`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `modelsEndpoint` | `string` | None | URL of an [OpenAI-compatible model list](03-sessions-and-models.md#choose-a-model). Times out after 10 seconds |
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

The responsive layout shell behind `OmniChat`. Coordinates the chat, session panel, docked canvas, and host application content. Needs only `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | The chat |
| `mode` | `ChatDisplayMode` | `"embedded"` | [Layout mode](02-layouts-and-theming.md#choose-a-layout) |
| `dockPosition` | `"left" \| "right" \| "top" \| "bottom"` | `"bottom"` for drawers, else `"right"` | Side of the panel |
| `title` | `string` | `"Chat"` | Header text and accessible name of the panel |
| `subtitle` | `ReactNode` | None | Second line of the panel header |
| `icon` | `ReactNode` | None | Logo in the panel header and on the built-in open button |
| `headerActions` | `ReactNode` | None | Buttons or links in the panel header, before Close |
| `showFullscreen` | `boolean` | `true` | Shows the Full screen icon in the panel header |
| `headerClassName` | `string` | None | Class for the panel header |
| `host` | `ReactNode` | None | Content beside an inline panel |
| `sessions` | `ReactNode` | None | Usually `SessionManager` |
| `canvas` | `ReactNode` | None | Content beside the chat. Pass `null` while you wait for it |
| `trigger` | `ReactElement` | Built-in button | Opens the panel |
| `open` | `boolean` | Uncontrolled | Controls the panel |
| `defaultOpen` | `boolean` | `false` | Initial state |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The panel opened or closed |
| `className` | `string` | None | Class for the layout |
| `components`, `classNames` | See [above](#chat-components) | None | `FullscreenButton`, and the classes `fullscreenButton` and `panel` |

To add New chat and Sessions to a panel header, pass [`<SessionControls />`](#sessioncontrols) as `headerActions`. In `embedded` mode, the chat and canvas sit side by side from 1024 px and collapse into tabs below that width. That mode has no header of its own; `OmniChat` adds one above it. **Styling:** the root is `[data-slot="oc-layout"]` with `data-mode`, and a panel that fills the window has `data-full`. **Accessibility:** modal panels trap focus, close with Escape and return focus to the trigger.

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

Renders A2UI v1.0 surfaces from an `A2UIMessageProcessor`. `OmniChat` and `ChatManager` render it automatically, or you can mount it directly anywhere inside a `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `processor` | `A2UIMessageProcessor` | Required | Processor whose registry contains the catalogs |
| `mode` | `"inline" \| "docked" \| "modal" \| "tabs"` | `"inline"` | How to show the surface |
| `surfaceId` | `string` | Required, except in `tabs` | Surface to show |
| `surfaces` | `readonly { surfaceId, title }[]` | Required in `tabs` | Surfaces to show as tabs. [`useA2UISurfaces`](11-hooks.md#hooks) returns those of the open chat |
| `value` | `string` | First surface | Surface ID of the open tab in `tabs` mode. Leave it out to let the user switch freely |
| `onValueChange` | `(surfaceId: string) => void` | None | Event. The user opened another tab |
| `children` | `ReactNode` | Required in `docked` | Content beside the surface |
| `title` | `string` | `"Canvas"` | Accessible name |
| `trigger` | `ReactNode` | The title | Opens the `modal` mode |
| `open` | `boolean` | Uncontrolled | Controls the `modal` mode |
| `defaultOpen` | `boolean` | `false` | Initial state of the `modal` mode |
| `onOpenChange` | `(open: boolean) => void` | None | Event. The modal opened or closed |
| `className`, `style` | `string`, `CSSProperties` | None | [Classes and styles for the outer element, or the dialog in `modal` mode](02-layouts-and-theming.md#set-sizes-borders-and-classes) |
| `classNames` | `A2UICanvasClassNames` | None | Classes for `tabList`, `tab` and `tabPanel` in `tabs` mode, and for `pane` and `handle` in `docked` mode |
| `a2uiClassNames` | `A2UIClassNames` | From the provider | [Classes for Basic Catalog components](14-a2ui-basic-catalog.md#style-basic-components). An entry replaces the provider's entry for that component |
| `onReloadSurface` | `(surfaceId: string) => void \| Promise<void>` | None | Event. The user pressed Reload after a surface failed |

An unknown surface renders nothing. A surface waiting for its `root` component renders a skeleton placeholder. **Styling:** the root is `[data-slot="oc-canvas-inline"]`, or `oc-canvas-dock` in `docked` mode. **Accessibility:** the resize divider in `docked` mode is a keyboard-accessible slider from 25% to 75%.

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

The default view for one tool call: a line with an icon, a readable name, the time and the status, above the exact tool name, the arguments and the result. Needs only `ThemeScope`.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `call` | `ToolCallRecord` | Required | The tool call |
| `title` | `string` | Readable tool name | Label for users |
| `defaultExpanded` | `boolean` | `true` | Shows the details at first |
| `showRawArguments` | `boolean` | `true` | Shows the arguments with a copy button |
| `showExecutionDuration` | `boolean` | `true` | Shows the time taken |
| `maxPreviewBytes` | `number` | `32768` | Largest argument preview |
| `processor` | `A2UIMessageProcessor` | From the provider | Renders surfaces in results |
| `resolveSurfaceId` | `(resourceUri: string) => string \| undefined` | None | Maps an MCP resource to a surface |

The output view adapts automatically to the result shape: text renders with basic Markdown formatting, an array of homogeneous flat objects renders as a table, `{ kind: "diff", diff }` renders as a diff, A2UI messages render as a surface, and everything else renders as a JSON tree. A string that holds a JSON list or object, as AG-UI sends it, gets the same views, except that A2UI messages in it stay a JSON tree. **Styling:** the root is `[data-slot="oc-tool"]` with the status in `data-state`. The header, `oc-tool-header`, holds the icon in `oc-tool-icon`, the name in `oc-tool-heading`, and the duration and status in `oc-tool-status`, which moves below a long name. The details are in `oc-tool-details`. **Accessibility:** status changes are announced politely and errors as alerts.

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

`ToolCallView` wrapped in the 4-level custom renderer resolver. Resolution checks `renderToolCall` first, then an exact tool name, the longest matching `prefix:*`, and `*`. Without a custom renderer match, it renders the standard view with your `tools`, `slots` and `defaults`. **Styling:** the standard view keeps the `[data-slot="oc-tool"]` root. A custom renderer supplies its own markup and must be accessible.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `config` | `ToolCallCustomizationConfig` | None | `tools` with [titles and icons](04-tools-and-approvals.md#show-tool-calls-in-the-chat), `renderers`, `renderToolCall`, `slots` and `defaults` |
| `call` | `ToolCallRecord` | Required | The tool call |
| `title` | `string` | Readable tool name | Label for users |
| `defaultExpanded` | `boolean` | `true` | Shows the details at first |
| `showRawArguments` | `boolean` | `true` | Shows the arguments |
| `showExecutionDuration` | `boolean` | `true` | Shows the time taken |
| `maxPreviewBytes` | `number` | `32768` | Largest argument preview |
| `processor` | `A2UIMessageProcessor` | From the provider | Renders surfaces in results |
| `resolveSurfaceId` | `(resourceUri: string) => string \| undefined` | None | Maps an MCP resource to a surface |

The available slots are `Header`, `StatusBadge`, `ArgumentViewer`, `OutputViewer`, `ApprovalBar` and `GroupContainer`. Each receives `call`, `title`, `status`, `args`, `output` and—except for `StatusBadge` and `ApprovalBar`—the standard content as `children`. `GroupContainer` receives only `calls` and `children`, and wraps two or more calls of a reply in `ToolCallGroup`. `title` is the title on screen. Use `call.toolName` for the exact name.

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

Displays the tool calls of a reply [as a list of steps](04-tools-and-approvals.md#show-tool-calls-in-the-chat) under an **Activity** header, or as one line for a single call. The header shows how long tools ran, where calls that overlap count once. Calls of different messages form separate lists, and a tool with its own renderer stands outside the list. Needs only `ThemeScope`. **Styling:** a list is an `[data-slot="oc-tool"]` with an `oc-tool-list` inside. **Accessibility:** the header is a button with `aria-expanded`, and its summary announces progress.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `calls` | `readonly ToolCallRecord[]` | Required | Calls in display order |
| `active` | `boolean` | Whether a call is unfinished | Whether the reply is still being written. The list folds when it ends |
| `config` | `ToolCallCustomizationConfig` | None | Same as [`ToolCallContainer`](#toolcallcontainer). `defaults.activity` sets when the list folds |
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

Lists tool calls waiting for user approval in the active session. Each request shows a readable title, the exact tool name and every argument. Users can approve, edit arguments, or reject with a reason. Renders nothing when no approvals are pending. `ChatManager` already includes it.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `toolCallConfig` | `ToolCallCustomizationConfig` | None | Its `tools` set the [title and icon](04-tools-and-approvals.md#show-tool-calls-in-the-chat) of each request |

**Styling:** each request is an `[data-slot="oc-review"]`. **Accessibility:** each request is a labeled group. An invalid edit shows an alert and keeps the entered text.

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

Isolates runtime failures inside an A2UI surface and provides a **Reload surface** recovery action. `A2UICanvas` already wraps every surface in one. **Styling:** the message is an `[data-slot="oc-surface-error"]`. **Accessibility:** the failure is announced as an alert.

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

Isolates an error in a single message so the rest of the conversation remains usable. `MessageList` already wraps each message in one. **Styling:** the message is an `[data-slot="oc-message-error"]`. **Accessibility:** the failure is announced as an alert.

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

Renders `fallback` when a custom tool renderer throws during render. Adds no markup of its own, so styling and accessibility come from the fallback element.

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

## Related guides

- [Getting started](01-getting-started.md)
- [React hooks reference](11-hooks.md)
- [UI primitives reference](12-ui-primitives.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
