// Open schema slots such as updateDataModel.value still need to be JSON on the wire.
export function isJson(value: unknown, parents = new Set<object>()): boolean {
  if (value === null || typeof value === "boolean" || typeof value === "string") return true;
  if (typeof value !== "object") return Number.isFinite(value);
  if (parents.has(value)) return false;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    return false;
  }
  parents.add(value);
  for (const item of Array.isArray(value) ? value : Object.values(value)) {
    if (!isJson(item, parents)) return false;
  }
  parents.delete(value);
  return true;
}
