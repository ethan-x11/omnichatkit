import type { ValidationError } from "../schemas/generated/validators";

export function error(keyword: string, instancePath: string, message: string): ValidationError[] {
  return [{ keyword, instancePath, schemaPath: "#/" + keyword, params: {}, message }];
}

export function childPath(path: string, key: string): string {
  return path + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1");
}

export function literalKey(key: string): string {
  return key.startsWith("@@") ? key.slice(1) : key;
}

// Use the same UAX #31 profile as the vendored ComponentId and Extensions schemas.
export function isA2UIIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[\p{XID_Start}_]\p{XID_Continue}*$/u.test(value);
}

export function invalidIdentifier(path: string) {
  return error("identifier", path, "must be a Unicode identifier");
}

export const mixins = new Set(["@weight", "@checks", "@accessibility"]);
export const componentKeys = new Set([...mixins, "@catalogId", "@metadata"]);
