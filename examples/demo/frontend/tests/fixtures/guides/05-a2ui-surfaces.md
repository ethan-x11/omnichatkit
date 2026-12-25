# A2UI surfaces and catalogs

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Render interactive [A2UI](https://a2ui.org/) v1.0 surfaces inline or in docked, modal, or tabbed canvases; drive full surface lifecycles (inline create, blank/progressive create, incremental component updates, RFC 6901 data model writes and `null` deletions, and idempotent surface deletion); handle actions and bidirectional function calls; promote tool results to surfaces; register custom catalogs; and enforce URL allowlists.

## Contents

- [Render A2UI surfaces](#render-a2ui-surfaces)
- [Surface lifecycle operations](#surface-lifecycle-operations)
  - [Create a surface inline](#create-a-surface-inline)
  - [Create a blank surface](#create-a-blank-surface)
  - [Update components](#update-components)
  - [Update the data model](#update-the-data-model)
  - [Delete a surface](#delete-a-surface)
- [Actions, functions and error envelopes](#actions-functions-and-error-envelopes)
  - [User actions and data model sync](#user-actions-and-data-model-sync)
  - [Call a renderer function](#call-a-renderer-function)
  - [Call an agent function](#call-an-agent-function)
  - [Error envelopes and codes](#error-envelopes-and-codes)
- [Display a tool result as A2UI](#display-a-tool-result-as-a2ui)
- [Add a custom catalog](#add-a-custom-catalog)
- [Limit links and media](#limit-links-and-media)

## Render A2UI surfaces

An A2UI surface arrives as a sequence of A2UI v1.0 messages: `createSurface`, followed by `updateComponents` and `updateDataModel` as state evolves, and `deleteSurface` when done. `OmniChat` and `ChatManager` process these messages automatically and attach each surface to the message that created it. Components reference their children by ID, and the component with ID `root` is the entry point.

`{ "@path": "/name" }` binds a property to the surface's RFC 6901 data model, and `{ "@call": "formatString", "args": {…} }` computes a value. This form keeps the submit button disabled until the user enters a non-empty name:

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

When the user presses the button, the adapter sends the `savePassenger` action envelope to your agent. The AG-UI adapter posts `{ envelope, metadata }` to `envelopeUrl`, or falls back to `url`. Return a JSON array of A2UI messages to update the surface, or an empty response.

`a2uiCanvasMode` controls where surfaces render: `inline` is the default, `docked` stacks every surface of the chat in a pane beside it, or in a **Canvas** tab on narrow layouts, and scrolls to the newest, `tabs` gives each surface a tab in that pane and opens the newest, and `modal` renders a button that opens the surface in a dialog.

Tabs show each surface's ID, and dialogs are called "Canvas". Pass `a2uiSurfaceTitle` to give users readable names, for example `a2uiSurfaceTitle={id => id.startsWith("ticket") ? "Your ticket" : "Details"}`. The name also appears while a surface loads or if it fails.

```tsx
import { OmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

export function DockedSurfaceChat() {
  return <OmniChat transport={transport} a2uiCanvasMode="docked" />;
}
```

In a layout you build yourself, `useA2UISurfaces()` returns the surfaces of the open chat for your own [`A2UICanvas`](10-chat-components.md#a2uicanvas). Set `showSurfaces={false}` on `ChatManager`, or each surface also appears in the conversation:

```tsx
import { A2UICanvas, ChatManager, OmniChatProvider, useA2UISurfaces, useOmniChat } from "omnichatkit";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";

const transport = createAGUIAdapter({ url: "/api/chat" });

function TripCanvas() {
  const { processor } = useOmniChat();
  const surfaces = useA2UISurfaces();
  return <A2UICanvas mode="tabs" processor={processor} surfaces={surfaces} />;
}

export function ChatWithOwnCanvas() {
  return (
    <OmniChatProvider config={{ transport }}>
      <ChatManager showSurfaces={false} />
      <TripCanvas />
    </OmniChatProvider>
  );
}
```

With `sessionStorage`, surfaces can also [return with their saved chat](03-sessions-and-models.md#save-surfaces-and-tool-results), including what the user typed.

Each [transport adapter](07-adapters.md#adapters) carries the same A2UI v1.0 message objects inside its protocol envelope:

| Transport | Inbound agent-to-renderer messages | Outbound renderer-to-agent envelopes |
| --- | --- | --- |
| [AG-UI](07-adapters.md#ag-ui) | SSE `CUSTOM` event with `name: "a2ui"` and `value` holding one message or an array | `POST { envelope, metadata }` to `envelopeUrl` (or `url`) |
| [A2A](07-adapters.md#a2a) | `DataPart` with `metadata.mimeType = "application/a2ui+json"` (activated via `X-A2A-Extensions`) | JSON-RPC message with `a2uiRendererCapabilities` and optional `a2uiRendererDataModel` metadata |
| [MCP](07-adapters.md#mcp) | `a2ui://` resource referenced in `_meta["org.a2ui/ui"]` (or `_meta.ui`), or tool result payloads | Reserved MCP tools `a2ui_action`, `a2ui_call_function`, `a2ui_function_response`, and `a2ui_error` |
| [Classic](07-adapters.md#classic) | SSE `data-a2ui` frames or tool results via the `a2ui` prop | Custom transport `sendProtocolEnvelope` when configured |

## Surface lifecycle operations

Every A2UI v1.0 wire envelope must declare `"version": "1.0"` and exactly one operation key. Messages that fail precompiled schema or graph validation are rejected atomically—no partial surface or data model state is published, `a2ui.frame.dropped_count` is incremented, and a structured `error` envelope is emitted when the payload identifies a `surfaceId`.

### Create a surface inline

`createSurface` initializes a new active surface. Only `surfaceId` is required. Optional fields are:

- `catalogId`: default catalog URI for the surface (defaults to the Basic Catalog, `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`).
- `sendDataModel`: when `true`, outbound `action` envelopes attach a snapshot of this surface's data model in transport metadata (defaults to `false`).
- `dataModel`: initial root JSON object for the surface. Always applied **before** `components` are registered so initial `@path` bindings resolve immediately.
- `components`: initial flat list of components (`minItems: 1` when present).
- `metadata.extensions`: optional extension metadata keyed by UAX #31 identifiers.

Creating a surface with a `surfaceId` that is already active fails with `DUPLICATE_SURFACE`. Delete the surface first with `deleteSurface` before reusing its ID.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "itinerary-card",
    "sendDataModel": true,
    "dataModel": {
      "passenger": { "name": "Rosa", "seat": "12A", "promoCode": "RAIL10" }
    },
    "components": [
      { "id": "root", "component": "Card", "child": "summary" },
      {
        "id": "summary",
        "component": "Text",
        "text": {
          "@call": "formatString",
          "args": { "value": "**${/passenger/name}** — Seat ${/passenger/seat}" }
        }
      }
    ]
  }
}
```

### Create a blank surface

To reserve a surface slot early in a turn and stream its data or components progressively, send `createSurface` with only `surfaceId` (and optional `catalogId`, `sendDataModel`, `dataModel`, or `metadata`) while omitting `components`:

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "live-booking",
    "sendDataModel": true
  }
}
```

- While no component with `"id": "root"` has been delivered yet (`surface.root === undefined`), `<A2UICanvas />` automatically displays a progressive `<Skeleton />` loading placeholder (`[data-slot="oc-surface-loading"]`).
- Once a later `updateComponents` frame supplies the `"root"` component, the skeleton transitions smoothly into the live surface tree.

### Update components

`updateComponents` incrementally upserts one or more components by `id` into an existing active surface (`surfaceId` and non-empty `components` array required). Components not listed in the message remain mounted and untouched.

```json
{
  "version": "1.0",
  "updateComponents": {
    "surfaceId": "live-booking",
    "components": [
      { "id": "root", "component": "Card", "child": "body" },
      { "id": "body", "component": "Column", "children": ["headline", "status"] },
      { "id": "headline", "component": "Text", "text": "### Booking status" },
      {
        "id": "status",
        "component": "Text",
        "text": { "@path": "/statusText" }
      }
    ]
  }
}
```

Key reconciliation rules:

- **Streaming deferral:** Components may reference child IDs that have not arrived yet. Missing children are deferred without error while frames stream; any still-missing IDs are reported through `onWarning` when the turn finishes (`processor.finishTurn()`).
- **DAGs allowed, cycles rejected:** Shared child references across branches are allowed, but any cycle (`A -> B -> A`) rejects the entire message with `CYCLIC_REFERENCE`.
- **Uniqueness and caps:** Repeating a component `id` within the same `updateComponents` array fails with `DUPLICATE_COMPONENT`. Total components per surface default to `maxComponentsPerSurface: 2000` (`COMPONENT_LIMIT`).
- **Active surface required:** Targeting an unknown `surfaceId` fails with `UNKNOWN_SURFACE`, and components failing catalog schema checks fail with `INVALID_COMPONENT`.

### Update the data model

`updateDataModel` mutates an active surface's isolated `SurfaceDataModel` using an RFC 6901 JSON Pointer (`surfaceId` and `value` are both required; `path` defaults to `"/"`). Only components subscribed to `path`, its ancestors, or its descendants re-render.

Write or create a nested value (missing intermediate plain objects are created automatically):

```json
{
  "version": "1.0",
  "updateDataModel": {
    "surfaceId": "live-booking",
    "path": "/statusText",
    "value": "Confirmed on platform 6"
  }
}
```

Delete a key (or splice out an array index) by setting `"value": null` explicitly:

```json
{
  "version": "1.0",
  "updateDataModel": {
    "surfaceId": "itinerary-card",
    "path": "/passenger/promoCode",
    "value": null
  }
}
```

Key data model rules:

- **Root reset and replacement:** Passing `"path": "/"` (or omitting `path`) with an object `value` replaces the entire root data model. Passing `"path": "/"` with `"value": null` resets the root data model to `{}`.
- **Required `value`:** Omitting `value` is a strict v1.0 schema violation (`VALIDATION_FAILED`). Always pass `"value": null` to delete.
- **Safety and size limits:** Pointer segments escape `/` as `~1` and `~` as `~0`. Keys named `__proto__`, `prototype`, or `constructor`, sparse array writes, non-object roots, nesting deeper than `maxDepth` (`32`), and models larger than `maxDataModelBytes` (`2 MiB`) are rejected with `INVALID_DATA_MODEL`.

### Delete a surface

`deleteSurface` tears down an active surface by `surfaceId`:

```json
{
  "version": "1.0",
  "deleteSurface": {
    "surfaceId": "live-booking"
  }
}
```

- Disposes of the surface's `SurfaceDataModel` and subscriptions and unmounts its UI.
- Aborts the surface's `AbortSignal`, canceling any in-flight `callAgentFunction` or `action` requests bound to that surface lifetime.
- Frees `surfaceId` so a subsequent `createSurface` can reuse the same ID cleanly.
- **Strictly idempotent:** Deleting an unknown or already-deleted `surfaceId` is a silent no-op and never emits an error.

## Actions, functions and error envelopes

In addition to surface state operations, A2UI v1.0 defines two inbound function messages (`callRendererFunction`, `agentFunctionResponse`) and four outbound renderer-to-agent envelopes (`action`, `callAgentFunction`, `rendererFunctionResponse`, `error`).

### User actions and data model sync

When a user triggers a component `action.event` (for example clicking a `Button`), the renderer resolves all `@path` and `@call` expressions inside `context` and `userMessage`, records an immutable SHA-256 `AuditEvent` (blocking dispatch if auditing fails), and sends an outbound `action` envelope:

```json
{
  "version": "1.0",
  "action": {
    "name": "savePassenger",
    "surfaceId": "guide-form",
    "sourceComponentId": "submit",
    "timestamp": "2026-12-24T12:00:00.000Z",
    "context": { "name": "Rosa" }
  }
}
```

- `catalogId` is included on `action` when the source component belongs to a different catalog than the surface's default `catalogId`.
- Transport metadata always carries `a2uiRendererCapabilities`. When the surface opted in with `createSurface.sendDataModel: true`, metadata also attaches `a2uiRendererDataModel: { version: "1.0", surfaces: { [surfaceId]: snapshot } }`.

### Call a renderer function

An agent can ask the browser to evaluate a catalog function via `callRendererFunction`. `callFunction.catalogId` is required. Pass `surfaceId` to evaluate against that surface's data model, or omit `surfaceId` to run in an isolated surface-independent context with `{}`:

```json
{
  "version": "1.0",
  "callRendererFunction": {
    "surfaceId": "itinerary-card",
    "functionCallId": "call-seat-1",
    "callFunction": {
      "@call": "selectedCount",
      "catalogId": "https://example.com/catalogs/seats",
      "args": {}
    }
  }
}
```

The renderer **always** replies with `rendererFunctionResponse` copying `functionCallId` verbatim (setting `"value": null` for `void` functions):

```json
{
  "version": "1.0",
  "rendererFunctionResponse": {
    "functionCallId": "call-seat-1",
    "value": 1
  }
}
```

- **Caller security guard:** Functions marked `allowedCallers: "rendererOnly"` (the default, including all 15 Basic Catalog functions) are rejected recursively—including inside nested `@call` or `${...}` expressions—with `INVALID_FUNCTION_CALL`. Only custom catalog functions explicitly opting into `"agentOnly"` or `"rendererOrAgent"` may be called by the agent.
- Calls exceeding `functionTimeoutMs` (default `30000` ms) abort and return `EXPRESSION_ERROR`.

### Call an agent function

When a surface expression, `@checks` rule, or button `action.functionCall` invokes a function that is not registered locally in the renderer's `CatalogRegistry`, the processor automatically dispatches `callAgentFunction` (with literal `@` keys escaped via `@@` doubling) and enters a pending state:

```json
{
  "version": "1.0",
  "callAgentFunction": {
    "surfaceId": "itinerary-card",
    "functionCallId": "call-fare-1",
    "callFunction": {
      "@call": "quoteFare",
      "catalogId": "https://example.com/catalogs/seats",
      "args": { "seat": "12A" }
    }
  }
}
```

The agent responds with `agentFunctionResponse` matching `functionCallId` with either `value` or `error`:

```json
{
  "version": "1.0",
  "agentFunctionResponse": {
    "functionCallId": "call-fare-1",
    "value": "$48"
  }
}
```

- While a `Button` awaits `agentFunctionResponse`, it enters a busy state automatically.
- If the agent returns an `error` or times out after `functionTimeoutMs`, property bindings resolve to `null` and emit an outbound `error` envelope (`code: "EXPRESSION_ERROR"` with `functionCallId`), `@checks` rules mark the input invalid, and actions halt.

### Error envelopes and codes

When an inbound message fails validation, graph reconciliation, data model guards, or expression evaluation, the renderer emits a structured `error` envelope back to the agent:

```json
{
  "version": "1.0",
  "error": {
    "code": "VALIDATION_FAILED",
    "surfaceId": "live-booking",
    "path": "/updateComponents",
    "message": "Invalid surface message"
  }
}
```

| Error code | Scope | Cause |
| --- | --- | --- |
| `VALIDATION_FAILED` | `surfaceId` + `path` | Inbound envelope failed strict A2UI v1.0 JSON Schema validation |
| `DUPLICATE_SURFACE` | `surfaceId` | `createSurface` targeted an already-active `surfaceId` |
| `UNKNOWN_SURFACE` | `surfaceId` | `updateComponents` or `updateDataModel` targeted an inactive `surfaceId` |
| `UNKNOWN_CATALOG` | `surfaceId` | Surface `catalogId` is not registered in `CatalogRegistry` |
| `DUPLICATE_COMPONENT` | `surfaceId` | Two components in the same `components` array share an `id` |
| `COMPONENT_LIMIT` | `surfaceId` | Surface exceeded `maxComponentsPerSurface` (default `2000`) |
| `INVALID_COMPONENT` | `surfaceId` | Component failed Basic Catalog schema validation or was not found in its custom catalog |
| `CYCLIC_REFERENCE` | `surfaceId` | Component parent/child references form a cycle |
| `INVALID_DATA_MODEL` | `surfaceId` | Unsafe pointer key, sparse array, non-object root, `maxDepth` (`32`), or `maxDataModelBytes` (`2 MiB`) exceeded |
| `INVALID_FUNCTION_CALL` | `rendererFunctionResponse` | Missing/unregistered `catalogId`, unknown `surfaceId`, or disallowed `"rendererOnly"` caller |
| `EXPRESSION_ERROR` | `functionCallId` / `rendererFunctionResponse` | Remote/local function failed, timed out, or a `regex` pattern failed the ReDoS guard |

## Display a tool result as A2UI

If your agent returns an A2UI surface inside a tool result, pass the optional `a2ui` prop to `ChatManager` or `OmniChat`. This example extracts a nested field from the output of `lookupTrain`:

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

- `toolName` matches exact case. Omitting it disables tool-result extraction while native A2UI events continue to work.
- Omit `identifier` to inspect the entire tool output. Use `"ui"` for a top-level property or an RFC 6901 JSON Pointer such as `"/items/0/ui"` for nested values (escape `/` as `~1` and `~` as `~0`).
- The extracted value may be a single v1.0 message, an ordered array of messages, or their JSON string. Missing fields and invalid messages produce no surface, and the original tool output is preserved.
- This also works with browser tools registered via `useToolAction`. Emit each `createSurface` once and send `updateComponents` or `updateDataModel` for subsequent updates.

## Add a custom catalog

A catalog tells an agent which custom components it may emit and tells the renderer how to draw them. `defineCatalog` validates the definition and throws if the schema and renderer map do not match. Pass custom catalogs through `a2uiCatalogs`—the Basic Catalog is always registered automatically.

Each renderer receives the raw component definition as sent by the agent (bindings are not pre-resolved). Read [`BasicCatalogContext`](14-a2ui-basic-catalog.md#basiccatalogcontext) to access the active surface processor and dispatch actions.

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

The agent can mix custom components with Basic Catalog components in the same surface by setting `@catalogId`:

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

A catalog can also define custom functions via `functions`. Each function requires a matching schema entry and an `execute(args, { signal, formatString })` callback. The schema's `allowedCallers` controls who may invoke it: `rendererOnly` (default), `agentOnly`, or `rendererOrAgent`.

## Limit links and media

By default, surfaces only open HTTP(S) links and load safe media URLs (blocking `javascript:`, `file:`, `blob:`, `vbscript:`, and SVG data URLs). Set `urlPolicy` to restrict destinations further. It receives the resolved link or media URL and `{ sessionId }`, and returns `true` to allow it.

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

A blocked link displays "Action failed. Try again." and blocked media is omitted. `urlPolicy` covers all Basic Catalog components; validate URLs inside your own custom catalog components directly.

## Related guides

- [A2UI Basic Catalog reference](14-a2ui-basic-catalog.md)
- [Core and A2UI engine reference](15-core-and-a2ui-engine.md)
- [Server proxy, macros and inference](08-server-and-macros.md)
- [Tools and approvals](04-tools-and-approvals.md)
