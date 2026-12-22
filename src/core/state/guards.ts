import type { OmniChatState } from "./types";

export function lookup<T>(records: Record<string, T>, id: string | null, kind: string): T {
  const record = id !== null && Object.hasOwn(records, id) ? records[id] : undefined;
  if (record === undefined) throw new Error(`Unknown ${kind} ID`);
  return record;
}

export function requireInactiveStream(state: OmniChatState) {
  if (state.stream.activeMessageId !== null) throw new Error("Finish the active stream first");
}
