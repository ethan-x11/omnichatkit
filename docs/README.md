# OmniChatKit documentation

[Package README](../README.md) · [Apache-2.0 License](../LICENSE)

Welcome to the developer documentation for `omnichatkit@1`, a plug and play chat with saved sessions and A2UI surfaces. Start with one component and props, then replace parts only where you need to. Every workflow guide and API reference below is type-checked against the built package and backed by verified examples.

## Where to start

| Goal | Recommended guide |
| --- | --- |
| Install the package, import styles, and mount `<OmniChat />` | [Getting started](guides/01-getting-started.md) |
| Add your title, logo, welcome text, starter prompts, and disclaimer | [Add your brand and text](guides/06-customization-and-headless.md#add-your-brand-and-text) |
| Choose a floating, drawer, sheet, or embedded layout and brand theme | [Layouts and theming](guides/02-layouts-and-theming.md) |
| Connect an AG-UI, A2A v1.0, MCP, Vercel AI SDK, or custom backend | [Transport adapters](guides/07-adapters.md) |
| Render interactive A2UI v1.0 cards, forms, and custom catalogs | [A2UI surfaces and catalogs](guides/05-a2ui-surfaces.md) |
| Keep API keys on the server and expand server-side A2UI macros | [Server proxy, macros and inference](guides/08-server-and-macros.md) |

## Workflow guides

Step-by-step guides for configuring features, protocols, customization, and production deployments.

| Guide | Covers |
| --- | --- |
| [Getting started](guides/01-getting-started.md) | Installation, compiled styles, entry points, required providers, basic `<OmniChat />` & composed `<ChatManager />`, streaming vs. complete replies |
| [Layouts and theming](guides/02-layouts-and-theming.md) | All 6 `ChatDisplayMode` layouts, `dockPosition`, `host`/`trigger`, Light/Dark/High-Contrast OKLCH themes, accent `seed`, `@layer omnichat`, `--oc-*` tokens, Tailwind v4 `tokens.css`, `motionPreset` |
| [Sessions, models and input](guides/03-sessions-and-models.md) | `disabled`/`memory`/`api` session storage, HTTP routes & ETag `412` conflict recovery, model discovery & `mapReasoning`, attachments, and `VoiceInput` |
| [Tools and approvals](guides/04-tools-and-approvals.md) | Browser tool registration (`useToolAction`), HITL approve/edit/reject workflows, server tool streaming, and custom tool renderers (`toolRenderers`, `toolCallConfig`) |
| [A2UI surfaces and catalogs](guides/05-a2ui-surfaces.md) | All 6 inbound operations (`createSurface` inline & blank, `updateComponents`, `updateDataModel`, `deleteSurface`, `callRendererFunction`, `agentFunctionResponse`), all 4 outbound envelopes (`action`, `callAgentFunction`, `rendererFunctionResponse`, `error`), `a2uiCanvasMode`, tool-result surfaces, `defineCatalog`, and `urlPolicy` |
| [Customization, middleware and headless usage](guides/06-customization-and-headless.md) | Headless store & hooks (`useOmniChat`, `useChatStore`), brand and text props (`subtitle`, `icon`, `welcome`, `suggestions`, `disclaimer`), `components` & `classNames` slots, lifecycle `middleware`, `TelemetrySink` & SHA-256 `AuditEvent`s, and `onBeforePersist` PII masking |
| [Transport adapters](guides/07-adapters.md) | Shared HTTP options, `createAGUIAdapter`, `createA2AAdapter`, `createMCPAdapter`, `createClassicAdapter` (`chatApiSchema`, `readJSON`, `readSSE`), and custom `TransportAdapter`s |
| [Server proxy, macros and inference](guides/08-server-and-macros.md) | `createOmniChatHandler` Web Fetch proxy (CORS, `authenticate` + `X-Identity-Signature`, `rateLimit`, `resolveUpstream`), `MacroExpander`, and `createInferenceFormatAdapter` |
| [Troubleshooting](guides/09-troubleshooting.md) | Diagnostics and fixes for styling, provider boundaries, streaming/buffering, timeouts, attachments, A2UI surfaces, catalogs, tools, models, CORS, and server errors |

## Component and API reference

Exhaustive prop tables, TypeScript options, schema fields, accessibility notes, CSS `data-slot` hooks, and working examples organized by package entry point.

| Reference | Entry point | Covers |
| --- | --- | --- |
| [Chat components](guides/10-chat-components.md) | `omnichatkit` | All 19 chat, layout, session, model, canvas, tool, HITL, and error boundary components |
| [React hooks](guides/11-hooks.md) | `omnichatkit` | All headless hooks (`useOmniChat`, `useChatStore`, `useSessions`, `useModelSelection`, `useToolCalls`, `useToolAction`, `useHITL`, `useA2UISurfaces`, `useA2UISurface`, `useA2UICatalog`) |
| [UI primitives](guides/12-ui-primitives.md) | `omnichatkit/ui` | `ThemeScope`, `accentSeedStyle`, 23+ shadcn-style isolated primitives, sanitized `MarkdownView`, and `VoiceInput` |
| [Motion components](guides/13-motion.md) | `omnichatkit/motion` | `OmniMotionProvider`, `useOmniMotion`, `createMotionTokens`, `AutoScroll`, `MotionAccordion`, and `RunningStatus` |
| [A2UI Basic Catalog](guides/14-a2ui-basic-catalog.md) | `omnichatkit/a2ui/catalog-basic` | Common fields, all 15 Basic functions, React usage, CSS slots, `BasicCatalogContext`, and all 18 Basic Catalog components |
| [Core and A2UI engine](guides/15-core-and-a2ui-engine.md) | `omnichatkit/a2ui`, `omnichatkit/core` | React-free `A2UIMessageProcessor`, `CatalogRegistry`, `SurfaceDataModel`, 27 precompiled validators, vanilla store, branching reducers, session/model controllers, and stream router |

## Entry points and providers

Need a quick map of which subpaths are `"use client"` vs. React Server Component / Edge-safe, or which providers wrap which components? Start with [Entry points](guides/01-getting-started.md#entry-points) and [Required providers](guides/01-getting-started.md#required-providers).
