# OmniChatKit V1 server macros

Create one `MacroExpander` per authenticated tenant and chat session. Keep that instance across turns, process turns in order and release it when the session ends. The host owns session storage and expiry.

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

Use the returned `inferenceCatalog` in the model prompt. The renderer keeps the original catalog. Supply a `validate` callback for value constraints. The expander checks required fields and the A2UI envelope without compiling arbitrary host schemas at runtime.

For direct integration, call `expander.transformToTransport(message)` or `expander.transformBatch(messages)`. A batch commits its surface changes only after all messages validate. Expansions must be synchronous, preserve the invocation ID, and produce flat components with distinct IDs. Use `@catalogId` on emitted components that belong to a different catalog from the surface default.

For proxy integration, set `macroExpander` on `createOmniChatHandler` to a callback that resolves the session's expander from the verified identity and request. Return `undefined` to bypass expansion. The proxy transforms successful JSON, NDJSON, JSONL and SSE replies, including AG-UI A2UI custom events and Classic `data-a2ui` frames. Each input frame is limited to 2 MiB. A failed expansion errors the stream before emitting that frame.

Run `pnpm build` and `node --test tests/e2e/server/macros.test.mjs` to verify two turns against a local HTTP backend and the renderer.
