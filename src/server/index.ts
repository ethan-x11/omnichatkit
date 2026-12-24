export { createOmniChatHandler, type OmniChatServerOptions } from "./handler";
// eslint-disable-next-line @typescript-eslint/no-deprecated -- Preserve Next.js route exports during migration.
export { serveOmniChat } from "./handler";

/** @internal Used by the preview's server import probe. */
export const __entry = "omnichatkit/server";
