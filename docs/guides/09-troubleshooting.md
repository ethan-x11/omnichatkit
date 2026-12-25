# Troubleshooting

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Quick diagnostics and fixes for common styling, provider, streaming, session, tool, A2UI, and server proxy issues.

## Contents

- [Common issues and fixes](#common-issues-and-fixes)

## Common issues and fixes

| Problem | Likely cause and fix |
| --- | --- |
| Components have no styles | Import `omnichatkit/styles.css` once. Wrap UI primitives in [`ThemeScope`](12-ui-primitives.md#themescope) |
| "Chat hooks must be used inside OmniChatProvider" | Move the component below [`OmniChatProvider`](10-chat-components.md#omnichatprovider). A hook does not work in the component that renders the provider |
| "AG-UI stream ended before RUN_FINISHED" | End the stream with `RUN_FINISHED` or `RUN_ERROR` |
| The reply appears all at once | A server or proxy is buffering. Send `Cache-Control: no-store, no-transform` and disable buffering and compression for the route |
| A request times out | The adapter waits 30 seconds for the next chunk. Send a comment line such as `: ping` or raise `timeoutMs` |
| The chat resets on navigation or edits | The provider remounted. Keep the same `key`, or pass your own `store` |
| Changed `models` or `telemetry` settings have no effect | Store settings apply once. Give the provider a new `key` to start again |
| No attachment button | Set `acceptedFileTypes` and select a model with matching `modalities` |
| A surface does not appear | It needs a component with the ID `root`, and `version` must be `"1.0"`. Validate the message with `validateAgentToRenderer` and read its `errors` |
| Cards and forms are missing after a reload | Set `saveSurfaces: true` on `createApiSessionAdapter` and [add its route](03-sessions-and-models.md#save-surfaces-and-tool-results). `GET /:id` must return `surfaces`. Chats saved before 1.4.0 have none |
| A separate `ChatManager` is too short or too tall | Set `fill` on it, and give its container a height |
| "Canvas requires a registered catalog renderer" | Register the catalog with `a2uiCatalogs`, and check `catalogId` or `@catalogId` |
| "Expected a unique, nonempty tool name" | Two mounted components register the same tool |
| "Unknown default model" | `defaultModelId` must match an entry in `models` |
| Requests from another origin get status 403 | Add the origin to `cors.origins` in the server handler |
| "No backend configured", status 503 | Set `backendUrl`. Check the environment variable on the server |

## Related guides

- [Getting started](01-getting-started.md)
- [Transport adapters](07-adapters.md)
- [Server proxy, macros and inference](08-server-and-macros.md)
- [Core and A2UI engine reference](15-core-and-a2ui-engine.md)
