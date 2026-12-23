import type { A2UIValue } from "../validation/types";

export type DataModel = Record<string, A2UIValue>;
export interface DataModelLimits {
  /** Maximum UTF-8 bytes in the resulting JSON document. Defaults to 2 MiB. */
  maxDataModelBytes?: number;
  /** Maximum number of segments from the root to any value. Defaults to 32. */
  maxDepth?: number;
}

function limit(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError("Expected a positive integer limit");
  return value;
}

export function safeKey(key: string) {
  if (key === "__proto__" || key === "prototype" || key === "constructor") {
    throw new TypeError("Unsafe data model key");
  }
}

function checkDepth(depth: number, maxDepth: number) {
  if (depth > maxDepth) throw new RangeError("Data model exceeds maxDepth");
}

// Parse the whole pointer before lookup, including segments beyond a missing parent.
export function pointerSegments(path: string, maxDepth: number): string[] {
  if (path === "" || path === "/") return [];
  if (typeof path !== "string" || !path.startsWith("/")) throw new TypeError("Expected an absolute JSON Pointer");
  const keys = path.slice(1).split("/", Math.min(maxDepth + 1, 0xffffffff));
  checkDepth(keys.length, maxDepth);
  return keys.map(token => {
    if (/~(?![01])/u.test(token)) throw new TypeError("Invalid JSON Pointer escape");
    const key = token.replaceAll("~1", "/").replaceAll("~0", "~");
    safeKey(key);
    return key;
  });
}

function indexOfKey(key: string): number {
  if (!/^(?:0|[1-9][0-9]*)$/u.test(key)) throw new TypeError("Invalid JSON Pointer array index");
  return Number(key);
}

function child(node: DataModel | A2UIValue[], key: string): A2UIValue | undefined {
  if (Array.isArray(node)) {
    const index = indexOfKey(key);
    return Object.hasOwn(node, index) ? node[index] : undefined;
  }
  return Object.hasOwn(node, key) ? node[key] : undefined;
}

/** Returns undefined for a missing target. Both the RFC empty pointer and A2UI "/" address the root. */
export function readDataModel(model: DataModel, path = "/", { maxDepth = 32 }: DataModelLimits = {}): A2UIValue | undefined {
  let current: A2UIValue | undefined = model;
  for (const key of pointerSegments(path, limit(maxDepth))) {
    if (current === null || typeof current !== "object") return undefined;
    current = child(current, key);
  }
  return current;
}

function edit(node: A2UIValue | undefined, keys: string[], depth: number, value: A2UIValue): A2UIValue | undefined {
  const key = keys[depth];
  if (key === undefined) return value === null ? undefined : value;
  if (value === null && (node === null || typeof node !== "object")) return node;
  if (node === undefined) node = {};
  if (node === null || typeof node !== "object") throw new TypeError("Cannot write through a scalar");
  const previous = child(node, key);
  const next = edit(previous, keys, depth + 1, value);
  if (previous === next) return node;
  if (Array.isArray(node)) {
    const index = indexOfKey(key);
    if (index > node.length) throw new RangeError("Cannot create a sparse array");
    const copy = node.slice();
    if (next === undefined) copy.splice(index, 1);
    else copy[index] = next;
    return copy;
  }
  const copy = { ...node };
  if (next === undefined) Reflect.deleteProperty(copy, key);
  else copy[key] = next;
  return copy;
}

// Account incrementally so an oversized or deeply nested update never needs a full JSON serialization.
function checkModel(model: DataModel, remaining: number, maxDepth: number) {
  const parents = new Set<object>();
  function spend(bytes: number) {
    remaining -= bytes;
    if (remaining < 0) throw new RangeError("Data model exceeds maxDataModelBytes");
  }
  function stringBytes(value: string) {
    // Stringify handles control characters and unpaired surrogates. Avoid an encoded copy.
    spend(value.length);
    const json = JSON.stringify(value);
    spend(json.length - value.length);
    for (const char of json) {
      const unit = char.charCodeAt(0);
      if (unit >= 128) spend(unit < 2048 ? 1 : 2);
    }
  }
  function visit(node: A2UIValue | undefined, depth: number) {
    checkDepth(depth, maxDepth);
    if (typeof node === "string") {
      stringBytes(node);
      return;
    }
    if (node === null || typeof node === "boolean" || Number.isFinite(node)) {
      spend(JSON.stringify(node).length);
      return;
    }
    if (typeof node !== "object" || parents.has(node)) throw new TypeError("Expected acyclic JSON data");
    parents.add(node);
    spend(2); // Braces or brackets.
    if (Array.isArray(node)) {
      spend(Math.max(0, node.length - 1));
      for (const item of node) visit(item, depth + 1);
    } else {
      if (Object.getPrototypeOf(node) !== Object.prototype && Object.getPrototypeOf(node) !== null) {
        throw new TypeError("Expected a plain data model object");
      }
      const keys = Object.keys(node);
      spend(Math.max(0, keys.length - 1) + keys.length); // Commas and colons.
      for (const key of keys) {
        safeKey(key);
        stringBytes(key);
        visit(node[key], depth + 1);
      }
    }
    parents.delete(node);
  }
  visit(model, 0);
}

/** Apply an updateDataModel payload immutably. Null deletes, and a null root resets to {}.
 * Treat inserted values and shared branches as immutable. Only existing arrays use numeric indices.
 */
export function updateDataModel(
  model: DataModel,
  update: { path?: string; value: A2UIValue },
  { maxDataModelBytes = 2 * 1024 * 1024, maxDepth = 32 }: DataModelLimits = {},
): DataModel {
  const { path = "/", value } = update;
  if (!Object.hasOwn(update, "value") || typeof value === "undefined") throw new TypeError("Missing data model value");
  const keys = pointerSegments(path, limit(maxDepth));
  const result = edit(model, keys, 0, value) ?? {};
  if (typeof result !== "object" || Array.isArray(result)) throw new TypeError("Expected an object at the data model root");
  checkModel(result, limit(maxDataModelBytes), maxDepth);
  return result;
}
