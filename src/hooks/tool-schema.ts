import type { StandardSchemaV1 } from "@standard-schema/spec";
import { validateSafePortableRegex } from "../a2ui/security/regex-guard";
import { isJson } from "../a2ui/validation/strict";
import type { JsonValue } from "../core/state/types";
import { frameBytes } from "../core/stream/frames";

export type ToolArgs = Record<string, JsonValue>;
export type ParametersSchema = StandardSchemaV1 | Readonly<Record<string, unknown>>;

export function object(value: unknown): value is ToolArgs {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function standard(schema: ParametersSchema): schema is StandardSchemaV1 {
  return "~standard" in schema;
}

function equal(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equal(v, b[i] ?? null));
  if (!object(a) || !object(b)) return false;
  return Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([key, v]) => Object.hasOwn(b, key) && equal(v, b[key] ?? null));
}

// Interpret the tool parameter vocabulary without dynamic code generation or remote references.
// Unknown assertions fail closed. Use Standard Schema for other dialects and transformations.
function matches(schema: unknown, value: JsonValue): boolean {
  if (!object(schema)) return schema === true;
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  const size = typeof value === "string" ? Array.from(value).length : Array.isArray(value) ? value.length : 0;
  return Object.entries(schema).every(([key, rule]) => {
    switch (key) {
      case "title": case "description": case "default": case "examples": case "$schema": return true;
      case "type": return (Array.isArray(rule) ? rule : [rule]).some(type =>
        type === kind || (type === "integer" && Number.isInteger(value)));
      case "enum": return Array.isArray(rule) && rule.some(item => equal(item, value));
      case "const": return equal(rule, value);
      case "required": return !object(value) || (Array.isArray(rule) &&
        rule.every(name => typeof name === "string" && Object.hasOwn(value, name)));
      case "properties": return !object(value) || (object(rule) && Object.entries(rule).every(([name, child]) =>
        !Object.hasOwn(value, name) || matches(child, value[name] ?? null)));
      case "additionalProperties": return !object(value) || Object.entries(value).every(([name, child]) =>
        (object(schema.properties) && Object.hasOwn(schema.properties, name)) || matches(rule, child));
      case "items": return !Array.isArray(value) || value.every(item => matches(rule, item));
      case "minItems": case "maxItems": case "minLength": case "maxLength":
        if (key.endsWith("Items") ? !Array.isArray(value) : typeof value !== "string") return true;
        return typeof rule === "number" && (key.startsWith("min") ? size >= rule : size <= rule);
      case "minimum": return typeof value !== "number" || (typeof rule === "number" && value >= rule);
      case "maximum": return typeof value !== "number" || (typeof rule === "number" && value <= rule);
      case "exclusiveMinimum": return typeof value !== "number" || (typeof rule === "number" && value > rule);
      case "exclusiveMaximum": return typeof value !== "number" || (typeof rule === "number" && value < rule);
      case "pattern":
        if (typeof value !== "string") return true;
        if (typeof rule !== "string") return false;
        validateSafePortableRegex(rule, value);
        return new RegExp(rule, "u").test(value);
      case "allOf": return Array.isArray(rule) && rule.every(child => matches(child, value));
      case "anyOf": return Array.isArray(rule) && rule.some(child => matches(child, value));
      case "oneOf": return Array.isArray(rule) && rule.filter(child => matches(child, value)).length === 1;
      case "not": return !matches(rule, value);
      default: throw new TypeError("Unsupported tool schema keyword");
    }
  });
}

function snapshot(input: unknown) {
  if (!object(input) || !isJson(input)) throw new TypeError("Expected a JSON object");
  const text = JSON.stringify(input);
  frameBytes(text, 1024 * 1024);
  return JSON.parse(text) as ToolArgs;
}

export async function validateArgs(schema: ParametersSchema, input: unknown): Promise<ToolArgs> {
  try {
    const args = snapshot(input);
    if (standard(schema)) {
      const result = await schema["~standard"].validate(args);
      if (!result.issues) return snapshot(result.value);
    } else if (matches(schema, args)) return args;
  } catch (cause) {
    throw new TypeError("Invalid tool arguments", { cause });
  }
  throw new TypeError("Invalid tool arguments");
}
