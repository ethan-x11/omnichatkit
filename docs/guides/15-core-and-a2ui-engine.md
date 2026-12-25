# Core and A2UI engine reference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Reference for the two framework-agnostic, React-free universal packages—`omnichatkit/a2ui` and `omnichatkit/core`—safe for React Server Components, Node.js, Edge Workers, and non-React frontends.

## Contents

- [A2UI engine](#a2ui-engine)
- [Core](#core)
  - [Save with your own code](#save-with-your-own-code)

## A2UI engine

`omnichatkit/a2ui` works without React, DOM APIs, or a chat UI. OmniChatKit's chat components wire it for you, or you can import it directly to process surfaces from any transport or validate [A2UI](https://a2ui.org/) v1.0 messages on your server with zero runtime `eval`. For wire payloads and behavioral rules of every message type, see [Surface lifecycle operations](05-a2ui-surfaces.md#surface-lifecycle-operations) and [Actions, functions and error envelopes](05-a2ui-surfaces.md#actions-functions-and-error-envelopes).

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

`processor.process(message)` returns `false` for an invalid message and leaves the surface unchanged. `dispatchAction` sends an action envelope. `getSurfaceState(surfaceId)` copies a surface with its current data, and `restoreSurface(state)` draws it again. Call `dispose()` when you no longer need the processor.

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
| `telemetry` | None | Receives [message timings and rejections](06-customization-and-headless.md#observe-and-change-requests) |

Every precompiled standalone validator returns `true` or `false` and acts as a TypeScript type guard. After returning `false`, its `.errors` property describes every schema violation.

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

`omnichatkit/core` has zero React or DOM dependencies and provides the scoped vanilla store, branching reducers, streaming pipeline, session lifecycle controllers, model negotiation, and telemetry helpers.

| Export | Use |
| --- | --- |
| `createOmniChatStore({ instanceId, models, rehydrate, telemetry })` | Creates a store with `getState`, `subscribe`, `dispatch`, `selectSession`, `startStream` and `stopStream` |
| `getActiveThread(state, sessionId?)` | Messages on the active branch |
| `getSiblingInfo(state, messageId)` | Position among alternative versions |
| `editMessage`, `regenerateFrom`, `switchBranch` | Return a new state with a changed branch |
| `reduceOmniChatState(state, action)`, `reduceToolCall(call, event)` | The reducers behind the store |
| `createMemorySessionAdapter()`, `createApiSessionAdapter(options)`, `createDisabledSessionAdapter()` | [Session storage](03-sessions-and-models.md#save-sessions) |
| `createSessionController({ adapter, generateTitle })` | Creates, switches, saves, retries and forks sessions without the UI |
| `withToolCalls(message, toolCallsById)` | Adds finished tool calls to a message, so that [your own code](#save-with-your-own-code) can save them |
| `defaultSessionTitle(text)` | Title from the first message, up to 48 characters |
| `exportSession(snapshot, "json" \| "markdown")` | Exports a conversation as text |
| `createModelRegistry(models)`, `createModelController(options)` | Look up and switch models |
| `StreamFrameRouter`, `ReasoningExtractor` | Batch stream events and separate reasoning from text |
| `ResumableStreamError(cursor)` | Throw from a stream source to reconnect after `cursor`. The store retries three times |
| `createTelemetry(sink)` | Fills in the optional methods of a sink |

`createApiSessionAdapter` accepts `baseUrl` (required), `headers`, `fetch`, `timeoutMs` (`15000`) and [`saveSurfaces`](03-sessions-and-models.md#save-surfaces-and-tool-results) (`false`).

The primary top-level fields of `OmniChatState` are:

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

### Save with your own code

`OmniChat` and `OmniChatProvider` save tool calls and surfaces when you set `sessionStorage`. If your own code saves the messages instead, add both to what you write:

```ts
import type { A2UIMessageProcessor } from "omnichatkit/a2ui";
import { withToolCalls, type OmniChatStore, type SessionStorageAdapter } from "omnichatkit/core";

export async function saveReply(
  storage: SessionStorageAdapter, store: OmniChatStore, processor: A2UIMessageProcessor, messageId: string, surfaceIds: string[],
) {
  const { messagesById, toolCallsById } = store.getState();
  const message = messagesById[messageId];
  if (!message) return;
  await storage.appendMessages(message.sessionId, [withToolCalls(message, toolCallsById)]);
  const surfaces = surfaceIds.flatMap(id => processor.getSurfaceState(id) ?? []);
  await storage.saveSurfaces?.(message.sessionId, { surfaces, removedIds: [] });
}
```

- `getSurfaceState` leaves out passwords and returns `undefined` for an unknown surface.
- `restoreSurface` accepts the copy, also after `JSON.stringify` and `JSON.parse`. It returns `false` if the surface is invalid or its ID is in use, and never contacts the agent.
- You need `restoreSurface` only without `OmniChatProvider`. The provider restores the `surfaces` of a loaded chat itself.

## Related guides

- [A2UI surfaces and catalogs](05-a2ui-surfaces.md)
- [A2UI Basic Catalog reference](14-a2ui-basic-catalog.md)
- [Customization, middleware and headless usage](06-customization-and-headless.md)
- [Server proxy, macros and inference](08-server-and-macros.md)
