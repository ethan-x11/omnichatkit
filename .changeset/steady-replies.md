---
"omnichatkit": patch
---

Kept earlier surfaces, the waiting state and tool names readable.

- `a2uiCanvasMode="docked"` stacks every surface of the chat and scrolls to the newest. Before, a new surface hid the earlier ones.
- The typing dots stay until the reply ends, also while a tool runs or the agent pauses between parts. They step aside while a tool waits for the user's approval.
- Tool names, statuses and durations no longer break inside a word in narrow chats. The status and duration move below a long name, and names break after `_`, `.` or `:` and before a capital letter. New slots for styling: `oc-tool-title` and `oc-tool-status`.
