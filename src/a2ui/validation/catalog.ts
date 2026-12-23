import type { ValidationError } from "../schemas/generated/validators";
import type common from "../schemas/v1_0/common_types.json";
import { childPath, componentKeys, error, invalidIdentifier, isA2UIIdentifier } from "./rules";
import type { A2UIValue, Catalog, RendererCapabilities } from "./types";

type Errors = ValidationError[] | null;
type Fields = Record<string, A2UIValue>;
type Scope = "components" | "functions" | "$defs" | "args";

// Check the allowlist against the vendored schema without shipping its annotations.
const sharedNames: Record<keyof typeof common.$defs, true> = {
  ComponentId: true, CallId: true, AccessibilityAttributes: true, Extensions: true, ComponentCommon: true,
  Child: true, ChildList: true, DataBinding: true, DynamicValue: true, DynamicString: true, DynamicNumber: true,
  DynamicBoolean: true, DynamicStringList: true, FunctionCommon: true, IndexSystemFunction: true,
  FunctionCall: true, CheckRule: true, Checkable: true, Action: true, Surface: true, FunctionResponse: true,
};

function object(value: A2UIValue | undefined): value is Fields {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

// Resolve only against the supplied document and the vendored shared definitions.
// Neither a catalog's $id nor a nested base URI can redirect a lookup.
function localRef(ref: A2UIValue, catalog: Catalog): boolean {
  if (typeof ref !== "string") return false;
  const shared = "common_types.json#/$defs/";
  if (ref.startsWith(shared)) return Object.hasOwn(sharedNames, ref.slice(shared.length));
  if (!/^#\/(?:components|functions|\$defs)\/.+/u.test(ref) || /[%#\\]/u.test(ref.slice(1))) return false;
  let target: A2UIValue | undefined = catalog;
  for (const key of ref.slice(2).split("/")) {
    if (!target || typeof target !== "object" || !Object.hasOwn(target, key)) return false;
    target = (target as Fields)[key];
  }
  return object(target) || typeof target === "boolean";
}

function propertyName(name: A2UIValue, scope: Scope): boolean {
  if (typeof name !== "string") return false;
  return isA2UIIdentifier(name) || (scope === "components" && componentKeys.has(name))
    || (scope === "functions" && name === "@call");
}

function inspect(node: A2UIValue, path: string, catalog: Catalog, scope: Scope): Errors {
  if (!node || typeof node !== "object") return null;
  for (const [key, value] of Object.entries(node)) {
    const location = childPath(path, key);
    if (key === "$ref" || key === "$dynamicRef" || key === "$recursiveRef") {
      if (!localRef(value, catalog)) {
        return error("localRef", location, "must reference a local catalog schema or common_types.json");
      }
      continue;
    }
    if (key === "properties" || key === "$defs" || key === "dependentSchemas" || key === "patternProperties") {
      if (object(value)) {
        for (const [name, schema] of Object.entries(value)) {
          const field = childPath(location, name);
          if ((key === "properties" || key === "dependentSchemas") && !propertyName(name, scope)) {
            return invalidIdentifier(field);
          }
          const discriminator = (scope === "components" && name === "component") || (scope === "functions" && name === "@call");
          if (key === "properties" && discriminator && object(schema)
              && Object.hasOwn(schema, "const") && !isA2UIIdentifier(schema.const)) {
            return invalidIdentifier(field + "/const");
          }
          const childScope = scope === "functions" && name === "args" ? "args" : scope;
          const invalid = inspect(schema, field, catalog, childScope);
          if (invalid) return invalid;
        }
      }
      continue;
    }
    if ((key === "required" || key === "allowedParents" || key === "allowedChildren") && Array.isArray(value)) {
      const index = value.findIndex(name => key === "required" ? !propertyName(name, scope) : !isA2UIIdentifier(name));
      if (index !== -1) return invalidIdentifier(location + "/" + String(index));
    }
    const invalid = inspect(value, location, catalog, scope);
    if (invalid) return invalid;
  }
  return null;
}

export function catalogRules(catalog: Catalog, path = ""): Errors {
  for (const section of ["components", "functions", "$defs"] as const) {
    for (const [name, schema] of Object.entries(catalog[section] ?? {})) {
      const location = childPath(path + "/" + section, name);
      if (section !== "$defs" && !isA2UIIdentifier(name)) return invalidIdentifier(location);
      const invalid = inspect(schema, location, catalog, section);
      if (invalid) return invalid;
    }
  }
  return null;
}

export function rendererCapabilities(value: RendererCapabilities): Errors {
  for (const [index, catalog] of (value["1.0"].inlineCatalogs ?? []).entries()) {
    const invalid = catalogRules(catalog, "/1.0/inlineCatalogs/" + String(index));
    if (invalid) return invalid;
  }
  return null;
}
