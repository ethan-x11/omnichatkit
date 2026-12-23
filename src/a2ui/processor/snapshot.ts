import type { A2UIValue } from "../validation";

function freeze(value: A2UIValue) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
}

/** Keep validated schemas and component records isolated from subsequent caller mutations. */
export function frozenCopy<T extends A2UIValue>(value: T): T {
  const copy = structuredClone(value);
  freeze(copy);
  return copy;
}
