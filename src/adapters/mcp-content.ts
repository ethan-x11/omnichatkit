import { validateAgentToRenderer } from "../a2ui/schemas/generated/validators";
import type { A2UIAgentToRendererMessage as Message } from "../core/transport";
import { parseJSON } from "./sse";

export const extension = "org.a2ui/ui";
type Dict = Record<string, unknown>;
type Layout = Exclude<Message, { callRendererFunction: unknown } | { agentFunctionResponse: unknown }>;

export function record(value: unknown): value is Dict {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function required(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid MCP field");
  return value;
}

function matchesMime(value: unknown) {
  return typeof value === "string" && value.split(";", 1)[0]?.trim().toLowerCase() === "application/a2ui+json";
}

export function metadata(source: Dict) {
  const meta = record(source._meta) ? source._meta : {};
  const current = record(meta[extension]) ? meta[extension] : {};
  const legacy = record(meta.ui) ? meta.ui : {};
  const canonical = current.resourceUri !== undefined;
  const value = canonical ? current.resourceUri : legacy.resourceUri;
  const addresses = (Array.isArray(value) ? value : [value]).filter((uri): uri is string =>
    typeof uri === "string" && /^a2ui:\/\/[^\s/?#]+[^\s]*$/u.test(uri));
  // A canonical empty list suppresses descriptor templates, even with a legacy link present.
  const reject = current.mimeType !== undefined && !matchesMime(current.mimeType);
  return {
    uris: reject ? [] : canonical || addresses.length ? addresses : undefined,
    messages: current.messages,
    target: current.structuredContentSurfaceId,
    visibility: current.visibility ?? legacy.visibility,
  };
}

function messages(value: unknown): Message[] {
  if (!Array.isArray(value) || !value.every(item => validateAgentToRenderer(item))) {
    throw new Error("Invalid MCP A2UI message list");
  }
  return value as Message[];
}

function resource(data: Dict) {
  return messages(parseJSON(required(data.text)));
}

export function templateMessages(result: Dict, uri: string) {
  if (!Array.isArray(result.contents) || !result.contents.length) throw new Error("Missing MCP layout");
  const layout: Layout[] = [];
  for (const item of result.contents as unknown[]) {
    if (!record(item) || item.uri !== uri || !matchesMime(item.mimeType)) throw new Error("Invalid MCP layout");
    for (const message of resource(item)) {
      // A reusable template must never replay an RPC.
      if (!("callRendererFunction" in message || "agentFunctionResponse" in message)) layout.push(message);
    }
  }
  return layout;
}

export function toolContent(result: Dict) {
  if (!Array.isArray(result.content)) throw new Error("Invalid MCP tool content");
  const meta = metadata(result);
  const updates = meta.messages === undefined ? [] : messages(meta.messages);
  const text: string[] = [];
  for (const block of result.content as unknown[]) {
    if (!record(block)) throw new Error("Invalid MCP content block");
    if (block.type === "text" && typeof block.text === "string") text.push(block.text);
    if (block.type === "resource" && record(block.resource) && matchesMime(block.resource.mimeType)) {
      updates.push(...resource(block.resource));
    }
  }
  return { meta, text, updates };
}

function layoutId(item: Layout) {
  const body = "createSurface" in item ? item.createSurface
    : "updateComponents" in item ? item.updateComponents
    : "updateDataModel" in item ? item.updateDataModel : item.deleteSurface;
  return required(body.surfaceId);
}

export function hydrate(
  layout: Layout[], updates: Message[], target: unknown, structured: unknown, active: Map<string, boolean>,
) {
  const ids = new Set(layout.map(layoutId));
  const output: Message[] = layout.filter(item => !active.has(layoutId(item)));
  output.push(...updates);
  const surfaceId = target ?? (ids.size === 1 ? [...ids][0] : undefined);
  if (surfaceId !== undefined && record(structured) && !updates.some(item =>
    ("updateDataModel" in item && item.updateDataModel.surfaceId === surfaceId) ||
    ("createSurface" in item && item.createSurface.surfaceId === surfaceId && "dataModel" in item.createSurface))) {
    output.push(...messages([{ version: "1.0", updateDataModel: { surfaceId, path: "/", value: structured } }]));
  }
  return output;
}
