import type { SurfaceDataModel } from "../data-model/surface";
import {
  validateAgentToRenderer, validateCheckRule, validateDynamicValue,
  type A2UIValue, type CheckRule, type Dynamic,
} from "../validation";
import { literalKey } from "../validation/rules";
import { checkResult, coerceDynamicBoolean, type ValidationResult } from "./coercion";

type Value = ReturnType<SurfaceDataModel["read"]>;
type Template = { path: string; index: number };
type Kinds = { string: string; number: number; boolean: boolean; stringList: string[] };

export interface ExpressionContext {
  model: SurfaceDataModel;
  /** Absolute ChildList path and zero-based index of the current item. */
  template?: Template;
  /** Receives resolved arguments. Return a local result or a v1.0 agent response envelope. */
  call?: (request: {
    name: string;
    args: Readonly<Record<string, Value>>;
    catalogId?: string;
    template?: Template;
  }) => Value | Promise<Value>;
}

function absolutePath(path: string, template?: Template): string {
  if (path.startsWith("/")) return path;
  if (!template) throw new TypeError("Relative path requires a list template");
  const { path: list, index } = template;
  if (!Number.isSafeInteger(index) || index < 0) throw new RangeError("Invalid template index");
  return (list === "/" ? "" : list) + "/" + String(index) + (path ? "/" + path : "");
}

// Resolve expressions before unescaping literal keys. Never interpret data returned by a binding or call.
async function resolve(input: A2UIValue, ctx: ExpressionContext): Promise<Value> {
  if (input === null || typeof input !== "object") return input;
  if (Array.isArray(input)) return Promise.all(input.map(async item => (await resolve(item, ctx)) ?? null));
  if (typeof input["@path"] === "string") return ctx.model.read(absolutePath(input["@path"], ctx.template));
  if (typeof input["@call"] === "string") {
    if (!ctx.call) throw new Error("Missing expression function handler");
    const response = await ctx.call({
      name: input["@call"],
      args: await fields((input.args ?? {}) as Record<string, A2UIValue>, ctx),
      ...(typeof input.catalogId === "string" && { catalogId: input.catalogId }),
      ...(ctx.template && { template: ctx.template }),
    });
    if (response && typeof response === "object" && validateAgentToRenderer(response) && "agentFunctionResponse" in response) {
      const reply = response.agentFunctionResponse;
      if ("error" in reply) throw Object.assign(new Error(reply.error.message), { functionCallId: reply.functionCallId });
      return reply.value;
    }
    return response;
  }
  return fields(input, ctx);
}

async function fields(input: Record<string, A2UIValue>, ctx: ExpressionContext) {
  const entries = await Promise.all(Object.entries(input).map(async ([key, item]) =>
    [literalKey(key), (await resolve(item, ctx)) ?? null] as const));
  return Object.fromEntries(entries);
}

/** Missing or incompatible bindings yield null, except booleans which use the D4 coercion table. */
export function evaluateDynamic<K extends keyof Kinds>(
  kind: K, input: Dynamic<Kinds[K]>, context: ExpressionContext,
): Promise<Kinds[K] | (K extends "boolean" ? never : null)>;
export async function evaluateDynamic(kind: keyof Kinds, input: A2UIValue, context: ExpressionContext) {
  if (!validateDynamicValue(input)) throw new TypeError("Invalid dynamic expression");
  const value = await resolve(input, context);
  if (kind === "boolean") return coerceDynamicBoolean(value);
  if (value == null) return null;
  if (kind === "number") return typeof value === "number" && Number.isFinite(value) ? value : null;
  if (kind === "stringList") {
    return Array.isArray(value) && value.every(item => typeof item === "string") ? [...value] : null;
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export async function evaluateCheckRule(rule: CheckRule, context: ExpressionContext): Promise<ValidationResult> {
  try {
    if (!validateCheckRule(rule)) throw new TypeError("Invalid check rule");
    return checkResult(await resolve(rule.condition, context), rule.message);
  } catch (error) {
    return {
      valid: false, code: "EXPRESSION_ERROR", severity: "error",
      message: error instanceof Error ? error.message : "Expression failed",
    };
  }
}
