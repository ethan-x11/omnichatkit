# omnichatkit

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
