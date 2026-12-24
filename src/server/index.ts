export * from "./inference";
export { MacroExpander, type MacroDefinition } from "./macros";
export { createOmniChatHandler, type OmniChatServerOptions, type RateLimitContext, type RateLimitDecision } from "./handler";
export type { ResolveUpstream, UpstreamContext } from "./handler/upstream";
export type { OmniChatIdentity } from "./middleware/identity";
export type { OmniChatCorsOptions } from "./middleware/origin";
// eslint-disable-next-line @typescript-eslint/no-deprecated -- Preserve Next.js route exports during migration.
export { serveOmniChat } from "./handler";

/** @internal Used by the preview's server import probe. */
export const __entry = "omnichatkit/server";
