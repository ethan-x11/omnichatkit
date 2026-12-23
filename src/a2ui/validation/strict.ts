import {
  validateCheckable, validateDataBinding, validateFunctionCall, type ValidationError, type Validator,
} from "../schemas/generated/validators";
import { childPath, componentKeys, error, invalidIdentifier, isA2UIIdentifier, mixins } from "./rules";
import type { A2UIAgentToRendererMessage, A2UIRendererToAgentMessage, A2UIValue } from "./types";

type Fields = Record<string, A2UIValue>;
type Errors = ValidationError[] | null;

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

function nested(check: Validator, value: unknown, path: string): Errors {
  if (check(value)) return null;
  return (check.errors ?? []).map(issue => ({ ...issue, instancePath: path + issue.instancePath }));
}

function properties(value: Fields, path: string, kind: "component" | "function" | "args" | "object"): Errors {
  for (const [key, child] of Object.entries(value)) {
    const location = childPath(path, key);
    if (kind === "function" && key === "args") {
      if (!child || typeof child !== "object" || Array.isArray(child)) {
        return error("type", location, "must be an argument object");
      }
      const invalid = properties(child, location, "args");
      if (invalid) return invalid;
      continue;
    }
    if (kind === "function" && key === "@call") {
      if (child !== "@index" && !isA2UIIdentifier(child)) return invalidIdentifier(location);
      continue;
    }
    if (kind === "component" && key === "component" && !isA2UIIdentifier(child)) return invalidIdentifier(location);
    if (/^@([^@]|$)/u.test(key)) {
      if (kind === "component" && componentKeys.has(key)) {
        if (mixins.has(key) && Object.hasOwn(value, key.slice(1))) {
          return error("duplicateMixin", location, "must not also supply " + key.slice(1));
        }
        if (key === "@metadata") continue;
        if (key === "@checks") {
          const invalid = nested(validateCheckable, value, path);
          if (invalid) return invalid;
        }
      } else {
        return error("reservedKey", location, "must escape a literal @ key with @@");
      }
    } else if (kind !== "object" && !isA2UIIdentifier(key)) {
      return invalidIdentifier(location);
    }
    const invalid = dynamic(child, location);
    if (invalid) return invalid;
  }
  return null;
}

export function dynamic(value: A2UIValue, path = ""): Errors {
  if (value === null || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const invalid = dynamic(item, path + "/" + String(index));
      if (invalid) return invalid;
    }
    return null;
  }
  if (Object.hasOwn(value, "@path")) return nested(validateDataBinding, value, path);
  if (Object.hasOwn(value, "@call")) {
    return nested(validateFunctionCall, value, path) ?? properties(value, path, "function");
  }
  return properties(value, path, "object");
}

export function component(value: Fields, path = ""): Errors {
  return properties(value, path, "component");
}

export function functionCommon(value: Fields): Errors {
  return properties(value, "", "function");
}

export function agentMessage(message: A2UIAgentToRendererMessage): Errors {
  if ("callRendererFunction" in message) {
    return dynamic(message.callRendererFunction.callFunction, "/callRendererFunction/callFunction");
  }
  if ("createSurface" in message || "updateComponents" in message) {
    const [name, payload] = "createSurface" in message
      ? ["createSurface", message.createSurface] as const
      : ["updateComponents", message.updateComponents] as const;
    for (const [index, item] of (payload.components ?? []).entries()) {
      const invalid = component(item, "/" + name + "/components/" + String(index));
      if (invalid) return invalid;
    }
  }
  return null;
}

export function rendererMessage(message: A2UIRendererToAgentMessage): Errors {
  return "callAgentFunction" in message
    ? dynamic(message.callAgentFunction.callFunction, "/callAgentFunction/callFunction")
    : null;
}
