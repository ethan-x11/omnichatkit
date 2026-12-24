import type { SurfaceDataModel } from "../data-model/surface";
import { displayValue, isBasic, runBasic, type BasicOptions } from "../functions/basic";
import type { BasicNavigation } from "../functions/navigation";
import {
  validateAgentToRenderer, validateCheckRule, validateDynamicValue, validateFunctionCall,
  type A2UIValue, type CheckRule, type Dynamic, type FunctionCall,
} from "../validation";
import { literalKey } from "../validation/rules";
import { checkResult, coerceDynamicBoolean, type ValidationResult } from "./coercion";

type Value = ReturnType<SurfaceDataModel["read"]>;
type Template = NonNullable<BasicOptions["template"]>;
export type Kinds = { string: string; number: number; boolean: boolean; stringList: string[] };

export interface RoutedContext extends ExpressionContext {
  route?(call: FunctionCall, resolve: (value: A2UIValue) => Promise<Value>, navigation?: BasicNavigation): Promise<Value>;
}

export interface ExpressionContext extends BasicOptions {
  model: SurfaceDataModel;
  /** Handles other catalogs and unknown functions with resolved arguments. */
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
export async function resolve(input: A2UIValue, ctx: RoutedContext, depth = 0, navigation?: BasicNavigation): Promise<Value> {
  if (input === null || typeof input !== "object") return input;
  if (Array.isArray(input)) return Promise.all(input.map(async item => (await resolve(item, ctx, depth)) ?? null));
  if (typeof input["@path"] === "string") return ctx.model.read(absolutePath(input["@path"], ctx.template));
  if (typeof input["@call"] === "string") {
    // Model-backed templates can recursively interpolate the same call.
    if (depth >= 32) throw new RangeError("Expression nesting limit");
    const call = input as FunctionCall;
    const nested = (item: A2UIValue) => resolve(item, ctx, depth + 1);
    if (ctx.route) return ctx.route(call, nested, navigation);
    if (isBasic(call)) return runBasic(call, ctx, nested);
    if (!ctx.call) throw new Error("Missing expression function handler");
    const response = await ctx.call({
      name: input["@call"],
      args: await fields(call.args ?? {}, ctx, depth + 1),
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
  return fields(input, ctx, depth);
}

async function fields(input: Record<string, A2UIValue>, ctx: ExpressionContext, depth: number) {
  const entries = await Promise.all(Object.entries(input).map(async ([key, item]) =>
    [literalKey(key), (await resolve(item, ctx, depth)) ?? null] as const));
  return Object.fromEntries(entries);
}

/** Navigation privileges apply exclusively to a top-level user action. */
export async function evaluateBasicFunction(
  call: FunctionCall, context: ExpressionContext, navigation?: BasicNavigation,
): Promise<Value> {
  if (!validateFunctionCall(call) || !isBasic(call)) throw new TypeError("Invalid Basic Catalog call");
  return runBasic(call, context, item => resolve(item, context, 1), navigation);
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
  return displayValue(value);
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
