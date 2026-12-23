import * as generated from "../schemas/generated/validators";
import type { ValidationError, Validator } from "../schemas/generated/validators";
import { catalogRules, rendererCapabilities } from "./catalog";
import { literalKey } from "./rules";
import { agentMessage, component, dynamic, functionCommon, isJson, rendererMessage } from "./strict";
import type {
  A2UIAgentToRendererMessage, A2UIRendererToAgentMessage, A2UIValue, AccessibilityAttributes, Action,
  AgentCapabilities, BasicCatalog, Checkable, CheckRule, ChildList, ComponentCommon, DataBinding, Dynamic,
  FunctionCall, FunctionCommon, FunctionResponse, IndexSystemFunction, RendererCapabilities, RendererDataModel,
} from "./types";

export type * from "./types";
export { isA2UIIdentifier } from "./rules";
export type { ValidationError };

export interface A2UIValidator<T> {
  (value: unknown): value is T;
  /** Diagnostics from the most recent call. Capture before reusing the validator. */
  readonly errors: readonly ValidationError[] | null;
}

function guard<T>(schema: Validator, strict?: (value: T) => ValidationError[] | null): A2UIValidator<T> {
  let errors: ValidationError[] | null = null;
  function validate(value: unknown): value is T {
    if (!isJson(value)) {
      errors = [{ keyword: "json", instancePath: "", schemaPath: "#", params: {}, message: "must be JSON" }];
      return false;
    }
    if (!schema(value)) {
      errors = schema.errors ?? null;
      return false;
    }
    errors = strict?.(value as T) ?? null;
    return errors === null;
  }
  Object.defineProperty(validate, "errors", { get: () => errors });
  return validate as A2UIValidator<T>;
}

export const validateAgentToRenderer = guard<A2UIAgentToRendererMessage>(generated.validateAgentToRenderer, agentMessage);
export const validateRendererToAgent = guard<A2UIRendererToAgentMessage>(generated.validateRendererToAgent, rendererMessage);
export const validateAgentCapabilities = guard<AgentCapabilities>(generated.validateAgentCapabilities);
export const validateRendererCapabilities = guard<RendererCapabilities>(generated.validateRendererCapabilities, rendererCapabilities);
export const validateRendererDataModel = guard<RendererDataModel>(generated.validateRendererDataModel);

export const validateComponentId = guard<string>(generated.validateComponentId);
export const validateCallId = guard<string>(generated.validateCallId);
export const validateAccessibilityAttributes = guard<AccessibilityAttributes>(generated.validateAccessibilityAttributes, dynamic);
export const validateExtensions = guard<Record<string, A2UIValue>>(generated.validateExtensions);
export const validateComponentCommon = guard<ComponentCommon>(generated.validateComponentCommon, component);
export const validateChild = guard<string>(generated.validateChild);
export const validateChildList = guard<ChildList>(generated.validateChildList);
export const validateDataBinding = guard<DataBinding>(generated.validateDataBinding);
export const validateDynamicValue = guard<NonNullable<A2UIValue>>(generated.validateDynamicValue, dynamic);
export const validateDynamicString = guard<Dynamic<string>>(generated.validateDynamicString, dynamic);
export const validateDynamicNumber = guard<Dynamic<number>>(generated.validateDynamicNumber, dynamic);
export const validateDynamicBoolean = guard<Dynamic<boolean>>(generated.validateDynamicBoolean, dynamic);
export const validateDynamicStringList = guard<Dynamic<string[]>>(generated.validateDynamicStringList, dynamic);
export const validateFunctionCommon = guard<FunctionCommon>(generated.validateFunctionCommon, functionCommon);
export const validateIndexSystemFunction = guard<IndexSystemFunction>(generated.validateIndexSystemFunction, dynamic);
export const validateFunctionCall = guard<FunctionCall>(generated.validateFunctionCall, dynamic);
export const validateCheckRule = guard<CheckRule>(generated.validateCheckRule, dynamic);
export const validateCheckable = guard<Checkable>(generated.validateCheckable, component);
export const validateAction = guard<Action>(generated.validateAction, dynamic);
export const validateSurface = guard<{ component?: "Surface"; child?: "root" }>(generated.validateSurface);
export const validateFunctionResponse = guard<FunctionResponse>(generated.validateFunctionResponse);

export const validateBasicCatalog = guard<BasicCatalog>(generated.validateBasicCatalog, catalogRules);
export const validateBasicComponent = guard<Record<string, A2UIValue> & { component: string }>(
  generated.validateBasicComponent, component,
);
export const validateBasicFunction = guard<FunctionCall>(generated.validateBasicFunction, dynamic);

function decodeKeys(value: A2UIValue): A2UIValue {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(decodeKeys);
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    literalKey(key), decodeKeys(child),
  ]));
}

/** Decode a wire DynamicValue once. Treat decoded literal keys as data, never as new expressions. */
export function decodeLiteralKeys(value: unknown): A2UIValue {
  if (!validateDynamicValue(value)) throw new TypeError("Invalid A2UI dynamic value");
  return decodeKeys(value);
}
