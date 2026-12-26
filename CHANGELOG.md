# omnichatkit

## 1.5.2

### Patch Changes

- `OmniChat`, `ChatManager`, `SessionManager`, `A2UICanvas` and `OmniChatProvider` accept `className` and `style`. You no longer need a wrapper element to set a width, a border or a theme variable.
  
  - `classNames.panel` on `OmniChat` and `LayoutShell` styles the window of a floating chat, drawer or sheet while it is open. It never gets larger than the browser window, and still fills it in full screen.
  - `A2UICanvas` accepts `classNames` with `tabList`, `tab`, `tabPanel`, `pane` and `handle`.
  - A closed `SessionManager` ignores your width and height, so it leaves no empty column.
  
  **Check this if you place `SessionManager` yourself:** the open list now fills a column that is wider than 20rem. Before, it stayed at 18rem and left the rest empty. To keep that, give `classNames.sessionPanel` a class with `min-width: 0`.

- Fixed: chat panels that open from the right only faded in instead of sliding, and from the bottom they jumped half the way. Opening an inline panel at the top of a scrolled page could also move the page.

## 1.5.1

### Patch Changes

- Fixed: in a short chat, an open approval pushed the message field out of view, and with many arguments also its own buttons. The request now scrolls inside its card while its buttons stay in view, and at least the first argument is always visible. Errors show directly above the buttons.

## 1.5.0

### Minor Changes

- Tool calls, approvals and the thinking line have a new, calmer look. Every chat gets it with this version.
  
  **What changes on screen**
  
  - Tool calls are lines with an icon, a readable name, the time and a check instead of bordered cards. Calls that follow each other form one **Activity** list, which is open while the agent works and folds when the reply is complete.
  - `get_weather_data` now reads "Get weather data", and `mcp__github__create_issue` reads "Create issue" with "github" beside it. The details of a call and its approval still show the exact name.
  - The details of a single call start closed. To open them as before, set `toolCallConfig={{ defaults: { defaultExpanded: true } }}`.
  - An opened call takes the height it needs instead of scrolling in a fixed box, so calls below it move down when its result arrives.
  - Failed calls show their error without being opened, and keep the list open. So do results that contain an interface.
  - Tools with your own renderer look the same as before. They stand outside the list and never fold.
  - Approvals list the arguments by name instead of as JSON. Approve, edit and reject work as before.
  - "Thought for 4.0s" now reads "Thought for 4 s".
  
  **New settings in `toolCallConfig`**
  
  - `tools` sets a title and an icon for each tool, for calls and approvals. A title can use the arguments, such as "Weather in Berlin".
  - `defaults.activity` can be `"open"` or `"closed"` to stop the list from folding or to keep it folded.
  - `ToolCallGroup` accepts `active`, and `HITLInterruptBar` accepts `toolCallConfig`, for layouts of your own.
  
  **Check these if you use them**
  
  - Your own CSS for `[data-slot="oc-tool"]` and `[data-slot="oc-review"]` still applies. The bordered frame is gone, so rules that only changed its color have no effect.
  - `--oc-tool-surface` now colors the details of an opened call. It had no effect before.
  - Slots such as `Header` receive the readable name as `title`. Renderers still receive the exact name unless you set a title. `call.toolName` always holds the exact name.
  - `ToolCallGroup` no longer splits calls by the time they ran.
  - Tests that look for "Finished 3 tools", "340ms" or the exact tool name on screen need the new texts.

### Patch Changes

- Fixed: the mouse wheel did not scroll the page while the pointer was over a chat or canvas with nothing to scroll, such as a new chat or a chat without a height of its own. Long conversations still keep the page in place at their ends. A canvas or `ScrollArea` that reaches its end now hands the wheel to the page.

## 1.4.0

### Minor Changes

- Saved chats now come back complete, with their tool cards and A2UI surfaces.
  
  **Before you upgrade:** with `sessionStorage`, your storage starts to receive tool arguments and results. They are part of the messages it already saves, in the `call` field of each `tool-call` part. If they can hold sensitive data, mask them in `onBeforePersist`.
  
  - Surfaces return as the user left them, with typed values and the result of each button. Memory storage needs no change. With `createApiSessionAdapter`, add the route `PATCH /:id/surfaces` to your server and set `saveSurfaces: true`. Your own adapter can add the optional `saveSurfaces` method.
  - If your server already returns `surfaces` with a chat, they now appear. Earlier versions ignored them.
  - Password fields are never saved. The new `onBeforePersistSurfaces` hook masks other values.
  - Reopening a chat never runs a tool or asks for approval again.
  - If your own code saves chats, use `withToolCalls` from `omnichatkit/core` and `getSurfaceState` and `restoreSurface` on `A2UIMessageProcessor`.
  
  Chats saved with an earlier version have no surfaces or tool cards to bring back.

- Added a sidebar for saved chats, header icons, full screen, and everything you need to place the chat, session list and canvas in your own page.
  
  **Sidebar.** With `sessionStorage`, a chat that is at least 768 px wide now shows its session list as a sidebar:
  
  - It holds your `icon`, `title` and `subtitle`, search, **New chat** and the saved chats. The header above the chat keeps your `headerActions`.
  - It closes to a strip of icons. The title then moves to the header.
  - It has no settings of its own. `sessionVariant="drawer"` and `"sheet"` still open the list in a panel, and `"none"` hides it.
  
  **Header icons.** Every chat with a header now shows these icons, to the right of your `headerActions`:
  
  - **New chat** starts an empty chat. With a sidebar, the button is there instead.
  - **Sessions** appears in small chats when `sessionStorage` is on. It opens the list as a dropdown instead of a drawer across the window.
  - **Full screen** fills the browser window. The same icon or Escape restores the size, and the message being written, the scroll position and a running reply are kept.
  
  To turn icons off, set `showNewChat={false}` or `showFullscreen={false}`. A small embedded chat without a header gets none of these icons, only a smaller Sessions button above its list.
  
  **Separate parts.**
  
  - `sessionStorage` and `generateTitle` in the `OmniChatProvider` config save each turn of `ChatManager`, fill `SessionManager` and name new chats. Leave them out if your own code already saves turns.
  - `SessionControls` adds the New chat and Sessions icons to your own header.
  - `SessionManager` accepts `variant="panel"` to stay open at any width, and `open` with `onOpenChange` for your own button.
  - `fill` on `ChatManager` makes it fill a container that has a height, without CSS of your own.
  - `showSurfaces={false}` leaves A2UI surfaces out of the conversation, and the `useA2UISurfaces` hook returns them for your own `A2UICanvas`.
  
  New `NewChatButton`, `SessionsButton` and `FullscreenButton` slots in `components`, with matching keys in `classNames`.
  
  Also fixed the message list, which could jump to the end when the chat changed size while the user was reading older messages.

## 1.3.2

### Patch Changes

- Fixed the arrows in JSON trees, which sat above their labels in apps that use Tailwind CSS. This affects tool arguments and results. Apps without Tailwind look the same as before.

## 1.3.1

### Patch Changes

- Fixed JSON tool results from AG-UI, which showed as one line of text.
  
  - A JSON list or object in a string result now shows as a table, diff or tree, as with other connections. Markdown no longer changes characters in it.
  - Custom renderers and the `OutputViewer` slot still receive the string your server sent. JSON with numbers that JavaScript would round stays text.
  - A long result is no longer drawn again for every update while the rest of the reply streams, on any connection.

- Removed the undocumented, internal `__entry` constant that six entry points exported. No documented export changed.

## 1.3.0

### Minor Changes

- Added props for your brand and text, so a finished chat needs no custom components.
  
  - `subtitle`, `icon` and `headerActions` join `title` in the header. The icon also appears on the built-in open button and the welcome screen. An embedded chat shows the header when you set any of the three; `showHeader` turns it on or off.
  - `welcome` replaces "Start a conversation", and `suggestions` adds starter prompts that send with one click.
  - `placeholder` sets the hint in the message field, and `disclaimer` adds small print below it.
  - `assistantName`, `userName`, `assistantAvatar` and `userAvatar` label messages, also for screen readers.
  - `a2uiSurfaceTitle` names A2UI surfaces in tabs and dialogs, where users saw surface IDs or "Canvas".
  - New `header`, `suggestions` and `disclaimer` keys in `classNames`, and a `Suggestion` slot in `components`.
  
  All of these are optional, and chats that set none of them look the same as before. `ChatManager`, `Composer`, `MessageList`, `MessageItem` and `LayoutShell` accept the matching props in custom layouts.
  
  `A2UICanvas` accepts `value` and `onValueChange` in `tabs` mode, so you can choose the open tab. It no longer resubscribes its surfaces when only their titles or the `surfaces` array change.

### Patch Changes

- Fixed panels and surfaces that stayed closed.
  
  - `defaultOpen` now applies when `display` changes from `embedded` to a panel.
  - With `a2uiCanvasMode="tabs"`, a new surface opens its tab. A tab the user picks stays open until another surface arrives.
  - When `Tabs` hides the panel that holds the keyboard focus, the focus moves to the open tab instead of being lost.

- Fixed A2UI dates that differed between a date field and the text beside it.
  
  - `formatDate` shows an ISO date and time as the agent wrote it, like `DateTimeInput` and A2UI's official renderers. Before, `2027-03-14T19:00:00Z` moved to the user's time zone, and a plain date could appear a day early.
  - To show the user's local time, send the time with the user's UTC offset, or pass `formatDate` a number of milliseconds.
  - `DateTimeInput` no longer stays empty when a value has parts it doesn't edit, an offset such as `+0530`, or more than three digits after the seconds. `min` and `max` accept the same values.

## 1.2.0

### Minor Changes

- Added automatic session titles.
  
  - `generateTitle` on `OmniChat` replaces the trimmed first message with a short title after the first reply, and the session list updates in place. It is off by default because it sends one extra request for each new chat, and it needs `sessionStorage`.
  - Titles are based only on the user's first message. `generateTitle={true}` sends it to the agent through the chat's transport, on a separate thread whose ID starts with `title_`. Pass a function to supply the title yourself.
  - Titles changed by the user are kept. If a title cannot be generated, the first message stays and the new `chat.session.title_error` metric is recorded.

## 1.1.0

### Minor Changes

- 61d3366: Redesigned the A2UI Basic Catalog, and made every part of it open to restyling.
  
  - All 18 components have a new look with raised cards, a clear type scale and matching controls. A card is now as wide as its content, with a minimum of `20rem`, instead of always filling the message. Set `--oc-a2ui-min-width: 100%` for full-width cards.
  - `a2uiClassNames` on `OmniChat`, `A2UICanvas` and the `OmniChatProvider` config adds classes to components and their parts. Agents still cannot send classes or styles.
  - New `--oc-a2ui-*` variables control card shape, borders, spacing, control size, icon size and widths. `--oc-a2ui-card-bg` and `--oc-a2ui-card-nested-bg` now take effect, and their defaults are swapped.
  - Visual styles moved from inline attributes to the stylesheet, so your CSS overrides them without `!important`. Each component also has a `data-a2ui` attribute with its name.
  - A `ChoicePicker` for a single choice uses radio buttons. Users can change their selection but can no longer clear it by selecting it again. Tests that look for checkboxes or pressed chips need an update.
  - `AudioPlayer` shows its `description` above the player.
  - Headings, dividers and spaced rows keep their size under Tailwind's reset and in centered columns.

### Patch Changes

- 61d3366: Kept earlier surfaces, the waiting state and tool names readable.
  
  - `a2uiCanvasMode="docked"` stacks every surface of the chat and scrolls to the newest. Before, a new surface hid the earlier ones.
  - The typing dots stay until the reply ends, also while a tool runs or the agent pauses between parts. They step aside while a tool waits for the user's approval.
  - Tool names, statuses and durations no longer break inside a word in narrow chats. The status and duration move below a long name, and names break after `_`, `.` or `:` and before a capital letter. New slots for styling: `oc-tool-title` and `oc-tool-status`.

## 1.0.0

Initial release.

- `OmniChat` adds a complete chat in embedded, floating, drawer and sheet layouts, with streaming Markdown, message editing, branches, sessions, model selection and voice input.
- Adapters connect to AG-UI, A2A v1.0, MCP and classic streaming or JSON backends.
- A2UI v1.0 renders interactive cards and forms from agents, with the 18 components and 15 functions of the Basic Catalog.
- Tool calls show their progress and results, and can wait for the user's approval.
- Hooks, a store without React, UI primitives and motion helpers support custom chats.
- Middleware can change requests and mask saved text, a URL policy limits links and media, and telemetry records audit events without their content.
- The server handler keeps credentials out of the browser and expands A2UI macros.
