# Server proxy, macros and inference

[OmniChatKit](../../README.md) · [Documentation](../README.md)

Keep API credentials off the client with `createOmniChatHandler`, expand domain-specific A2UI server macros across turns with `MacroExpander`, and parse streaming Direct JSON or Express model inference with bounded validation retries. `omnichatkit/server` uses Web Standard Fetch primitives and runs on Node.js 22+, Next.js App Router, Cloudflare Workers, Bun, and Deno.

## Contents

- [Server configuration](#server-configuration)
- [Expand server macros](#expand-server-macros)
- [Parse streaming inference](#parse-streaming-inference)

## Server configuration

`createOmniChatHandler` from `omnichatkit/server` returns a Web Fetch `(request: Request) => Promise<Response>` handler that proxies requests to one backend. Mount it for `OPTIONS` as well as the HTTP methods your routes use.

```ts
import { createOmniChatHandler } from "omnichatkit/server";

async function findUser(request: Request) {
  const session = request.headers.get("cookie");
  // Look the session up in your own auth system.
  return session ? { userId: "user-1", tenantId: "tenant-1", roles: ["traveler"] } : null;
}

export const handler = createOmniChatHandler({
  basePath: "/api",
  backendUrl: process.env.AGENT_URL,
  authenticate: findUser,
  identitySigningKey: process.env.IDENTITY_SIGNING_KEY,
  rateLimit: ({ identity }) => ({ allowed: identity !== undefined, retryAfterSeconds: 10 }),
  allowedModels: ["guide-small", "guide-large"],
  resolveUpstream: () => ({
    headers: { Authorization: `Bearer ${process.env.AGENT_API_KEY ?? ""}` },
  }),
});
```

| Option | Default | Description |
| --- | --- | --- |
| `backendUrl` | None | Backend address, with an optional path. Without it, requests get status 503 |
| `basePath` | `/api` | Mount path to remove. `/api/chat` becomes `/chat` on the backend |
| `cors` | Same origin | `{ origins, credentials }` for other origins |
| `authenticate` | None | Returns `{ userId, tenantId, roles }`, or `null` for status 401 |
| `identitySigningKey` | None | Secret of at least 32 bytes. Required with `authenticate` |
| `rateLimit` | None | Returns `{ allowed, retryAfterSeconds }`. Runs before the body is read |
| `maxBodyBytes` | 2 MiB | Largest request body |
| `allowedModels` | Any | Model IDs that requests may name |
| `resolveUpstream` | None | Returns headers for the backend. The place for API keys |
| `macroExpander` | None | Returns the [macro expander](#expand-server-macros) for a session |
| `security` | None | `apiKey`, `bearerToken`, `jwt` and `customMiddleware` checks |
| `identifyUser` | None | Older identity callback. Use `authenticate` |

- The upstream backend receives the authenticated user in `X-User-Id`, `X-Tenant-Id` and `X-User-Roles`, along with a signed HS256 token in `X-Identity-Signature`. Verify that token on the backend, including its 60-second expiry and its audience (the backend origin).
- Any identity headers spoofed by the browser are stripped before forwarding.
- The proxy waits up to 30 seconds for upstream response headers. Once headers arrive, streaming continues indefinitely and aborts upstream immediately when the client disconnects.
- `serveOmniChat` is deprecated; use `createOmniChatHandler`.

## Expand server macros

A server macro lets an LLM emit one compact domain component that your server expands into standard A2UI v1.0 catalog components before sending them to the browser. Create one `MacroExpander` per authenticated tenant and chat session, retain it across turns, process turns in order, and dispose of it when the session expires.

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

Include the returned `inferenceCatalog` in the model prompt while the browser renderer keeps the original catalog. Provide a `validate` callback for custom value constraints—`MacroExpander` validates required fields and the expanded A2UI v1.0 message without compiling schemas dynamically at runtime.

For direct integration, call `expander.transformToTransport(message)` or `expander.transformBatch(messages)`. A batch commits its `surfaceCatalogs` state only after all messages validate. Expansions must be synchronous, preserve the macro's `id` on one emitted component, and produce distinct component IDs. Use `@catalogId` on any emitted component belonging to a catalog other than the surface's default.

Inside the proxy, set `macroExpander` on `createOmniChatHandler` to a callback that resolves the session's `MacroExpander` from `{ request, identity }`, or returns `undefined` to skip expansion. The proxy expands JSON, NDJSON, JSONL and SSE replies—including AG-UI `CUSTOM` A2UI events and Classic `data-a2ui` frames—with a 2 MiB per-frame cap. A failed expansion ends the stream with an error before forwarding the malformed frame.

## Parse streaming inference

Use `createInferenceFormatAdapter` on your agent server to turn raw model output streams into ordered text chunks and validated A2UI v1.0 frames. It accepts synchronous or asynchronous iterables of strings or UTF-8 bytes.

| `format` | Input |
| --- | --- |
| `jsonl` | One message per line |
| `sse` | Messages in event data. Also accepts `event: text` and `[DONE]` |
| `express` | Prose that contains `<a2ui>…</a2ui>` blocks. Requires `compileExpress` |

```ts
import { createInferenceFormatAdapter, type MacroExpander } from "omnichatkit/server";

export function parseReply(
  chunks: AsyncIterable<Uint8Array>,
  session: MacroExpander,
  compileExpress: (dsl: string) => Promise<unknown>,
) {
  return createInferenceFormatAdapter({
    format: "express",
    compileExpress,
    macroExpander: session,
  }).parseStream(chunks);
}
```

Your `compileExpress` callback receives the contents of each complete `<a2ui>...</a2ui>` block and returns a v1.0 message or array of messages. Consume `{ type: "text", text }` and `{ type: "a2ui", payload }` events in order. When you pass `macroExpander` here, macros are already expanded—do not expand them a second time in the proxy. Each record or block is capped at 2 MiB.

To request self-correction from the model on schema errors, pass `retry({ attempt, errors })` returning a replacement payload (`attempt` starts at `1`; `maxRetries` accepts `0` through `2` and defaults to `2`). Without `retry`, invalid JSON or an invalid A2UI message throws `InferenceValidationError`, whose `errors` array lists every validation problem. Compiler and transport errors propagate unchanged. `validateWithRetry(value, options)` applies the same validation and retry loop to a single value and resolves to an array of valid messages.

## Related guides

- [Transport adapters](07-adapters.md)
- [A2UI surfaces and catalogs](05-a2ui-surfaces.md)
- [Core and A2UI engine reference](15-core-and-a2ui-engine.md)
- [Troubleshooting](09-troubleshooting.md)
