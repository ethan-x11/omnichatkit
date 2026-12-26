import { memo, useContext, useEffect, useMemo, useState } from "react";
import { basicCatalog } from "../../a2ui/catalog-basic/catalog";
import { Text } from "../../a2ui/catalog-basic/content";
import { CatalogRegistry } from "../../a2ui/catalog-registry";
import { A2UIMessageProcessor } from "../../a2ui/processor";
import { validateAgentToRenderer } from "../../a2ui/validation";
import type { JsonValue } from "../../core/state/types";
import { OmniChatContext } from "../../hooks/use-omni-chat";
import { A2UICanvas, type A2UICanvasProps } from "../a2ui-canvas";
import { JsonTree } from "./json";

type RecordValue = Record<string, JsonValue>;
function record(value: JsonValue | undefined): value is RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

type FlatRow = Record<string, string | number | boolean | null>;
function flatRows(rows: JsonValue[]): rows is FlatRow[] {
  const first = rows[0];
  if (!record(first)) return false;
  const keys = Object.keys(first);
  return keys.length > 0 && rows.every(row => record(row) && Object.keys(row).length === keys.length &&
    keys.every(key => Object.hasOwn(row, key) && (row[key] === null || typeof row[key] !== "object")));
}

function Table({ rows }: { rows: FlatRow[] }) {
  const keys = Object.keys(rows[0] ?? {});
  return (
    <div data-slot="oc-tool-table" tabIndex={0} role="group" aria-label="Table results">
      <table>
        <thead><tr>{keys.map(key => <th scope="col" key={key}>{key}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => (
          <tr key={index}>{keys.map(key => <td key={key}>{String(row[key])}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Diff({ text }: { text: string }) {
  return <pre data-slot="oc-tool-code" tabIndex={0}>{text.split(/\r?\n/).map((line, index) => {
    const kind = /^(?:@@|--- |\+\+\+ )/.test(line) ? "header"
      : line.startsWith("+") ? "add" : line.startsWith("-") ? "remove" : "context";
    return <span data-line={kind} key={index}>{line}{"\n"}</span>;
  })}</pre>;
}

export interface SurfaceOptions {
  /** Defaults to the nearest OmniChatProvider's processor. */
  processor?: A2UICanvasProps["processor"];
  /** Resolve an MCP layout resource to its already hydrated local surface. */
  resolveSurfaceId?: (resourceUri: string) => string | undefined;
}

function surfaceMessage(value: JsonValue) {
  if (!record(value) || value.version !== "1.0" || !validateAgentToRenderer(value)) return;
  if ("createSurface" in value) return value.createSurface.surfaceId;
  if ("updateComponents" in value) return value.updateComponents.surfaceId;
  if ("updateDataModel" in value) return value.updateDataModel.surfaceId;
}

/** The interface that a result contains or refers to. */
export function surface(value: JsonValue, resolve?: SurfaceOptions["resolveSurfaceId"]) {
  const meta = record(value) && record(value._meta) ? value._meta["org.a2ui/ui"] : undefined;
  let target: string | undefined;
  if (record(meta)) {
    const id = meta.structuredContentSurfaceId ?? meta.surfaceId;
    if (typeof id === "string" && id.trim()) target = id;
    const uri = meta.resourceUri;
    if (!target && typeof uri === "string" && /^a2ui:\/\/[^\s/?#]+[^\s]*$/u.test(uri)) {
      target = resolve?.(uri);
    }
  }
  const source = record(meta) ? meta.messages : value;
  const messages = Array.isArray(source) ? source : source ? [source] : [];
  const first = messages[0];
  const id = target ?? (first && surfaceMessage(first));
  if (!id) return;
  if (messages.length && messages.every(message => surfaceMessage(message) === id)) return { id, messages };
  if (target) return { id: target };
}

// Only replay validated layout messages in an isolated processor. Never dispatch RPCs or
// write a saved result back into the live chat when a viewer mounts.
function InlineSurface({ messages, id, value }: { messages: JsonValue[]; id: string; value: JsonValue }) {
  const [snapshot, setSnapshot] = useState<{ source: JsonValue; client: A2UIMessageProcessor | null }>();
  useEffect(() => {
    const client = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
    setSnapshot({ source: value, client: messages.every(message => client.process(message)) ? client : null });
    return () => { client.dispose(); };
  }, [messages, value]);
  if (!snapshot || snapshot.source !== value) return null;
  return snapshot.client ? <A2UICanvas processor={snapshot.client} surfaceId={id} /> : <JsonTree value={value} />;
}

/** AG-UI sends every result as a string. Read a JSON list or object from it, and leave any other text alone. */
function readResult(value: JsonValue): JsonValue {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value, (_key, item: JsonValue) => {
      // JSON.parse rounds larger numbers, such as 64-bit IDs. Text keeps every digit.
      if (typeof item === "number" && Math.abs(item) > Number.MAX_SAFE_INTEGER) throw new RangeError("Number too large");
      return item;
    }) as JsonValue;
  } catch (error) {
    // Text may only start like JSON, and very deep nesting can exceed the call stack.
    if (error instanceof SyntaxError || error instanceof RangeError) return value;
    throw error;
  }
}

/** Memoized because the rest of a streaming reply redraws its tool cards, and a large result is slow to draw. */
export const ToolOutput = memo(function ToolOutput({ value, processor, resolveSurfaceId }: SurfaceOptions & { value: JsonValue }) {
  const runtime = useContext(OmniChatContext);
  // Surfaces in a string are left to the chat's a2ui option, which would otherwise show them twice.
  const target = useMemo(() => surface(value, resolveSurfaceId), [value, resolveSurfaceId]);
  const result = useMemo(() => readResult(value), [value]);
  // Tool strings use the catalog's Markdown subset. Links, images and HTML stay inert.
  if (typeof result === "string") return <Text text={result} />;
  if (record(result) && result.kind === "diff") {
    const text = result.diff ?? result.content;
    if (typeof text === "string") return <Diff text={text} />;
  }
  const client = processor ?? runtime?.processor;
  if (target) {
    if (client && (!target.messages || client.getSurface(target.id))) {
      return <A2UICanvas processor={client} surfaceId={target.id} />;
    }
    if (target.messages) return <InlineSurface messages={target.messages} id={target.id} value={value} />;
  }
  if (Array.isArray(result) && flatRows(result)) return <Table rows={result} />;
  return <div data-slot="oc-tool-code"><JsonTree value={result} /></div>;
});
