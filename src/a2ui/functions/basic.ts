import type { SurfaceDataModel } from "../data-model/surface";
import { coerceDynamicBoolean } from "../expressions/coercion";
import { parseFormatString } from "../expressions/format-string";
import { validateSafePortableRegex } from "../security/regex-guard";
import type { A2UIValue, BasicCatalog, FunctionCall } from "../validation";
import { formatDate } from "./date";
import { openUrl, type BasicNavigation, type UrlPolicy } from "./navigation";

type Value = ReturnType<SurfaceDataModel["read"]>;
type Resolve = (input: A2UIValue) => Promise<Value>;
export interface BasicOptions {
  locale?: string;
  timeZone?: string;
  /** Absolute ChildList path and zero-based index of the current item. */
  template?: { path: string; index: number };
  urlPolicy?: UrlPolicy;
}

export const basicCatalogId: BasicCatalog["catalogId"] = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const names = new Set([
  "@index", "formatString", "required", "regex", "length", "numeric", "email", "formatNumber",
  "formatCurrency", "formatDate", "pluralize", "openUrl", "and", "or", "not",
]);

export function isBasic(call: FunctionCall) {
  return (call.catalogId === undefined || call.catalogId === basicCatalogId) && names.has(call["@call"]);
}

function invalid(): never {
  throw new TypeError("Invalid Basic Catalog arguments");
}

function number(value: Value) {
  return typeof value === "number" && Number.isFinite(value) ? value : invalid();
}

function string(value: Value) {
  return typeof value === "string" ? value : invalid();
}

function email(value: Value) {
  if (typeof value !== "string" || value.length > 254) return false;
  const [local, domain, extra] = value.split("@");
  if (!local || !domain || extra !== undefined || local.length > 64 || !domain.includes(".")) return false;
  return local.split(".").every(part => /^[a-z0-9!#$%&'*+/=?^_{}|~-]+$/i.test(part))
    && domain.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export function displayValue(value: Value): string {
  return value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
}

export async function runBasic(
  call: FunctionCall, options: BasicOptions, resolve: Resolve, navigation?: BasicNavigation,
): Promise<Value> {
  const { "@call": name, args = {} } = call;
  const { locale, timeZone } = options;
  // Resolve each operand on demand. A skipped branch must never reach the host.
  if (name === "and" || name === "or") {
    if (!Array.isArray(args.values) || args.values.length < 2) invalid();
    const stop = name === "or";
    for (const item of args.values) {
      if (coerceDynamicBoolean(await resolve(item)) === stop) return stop;
    }
    return !stop;
  }

  if (name === "openUrl" && !navigation) throw new Error("Navigation requires a user action");
  const fields = await resolve(args) as Readonly<Record<string, Value>>;
  const { value, min, max, decimals, grouping } = fields;
  switch (name) {
    case "@index": {
      const index = options.template?.index;
      if (index === undefined || !Number.isSafeInteger(index) || index < 0) invalid();
      return index + number(fields.offset ?? 0);
    }
    case "formatString": {
      let result = "";
      for (const part of parseFormatString(string(value))) {
        result += typeof part === "string" ? part : displayValue(await resolve(part.expression));
      }
      return result;
    }
    case "required":
      return { valid: value != null && (typeof value !== "string" || !!value.trim())
        && (!Array.isArray(value) || value.length > 0) };
    case "regex": {
      if (typeof value !== "string") return { valid: false };
      const pattern = string(fields.pattern);
      validateSafePortableRegex(pattern, value);
      return { valid: new RegExp(pattern, "u").test(value) };
    }
    case "length":
    case "numeric": {
      const n = name === "numeric" ? value : typeof value === "string" ? Array.from(value).length
        : Array.isArray(value) ? value.length : null;
      return { valid: typeof n === "number" && Number.isFinite(n)
        && (min === undefined || n >= number(min)) && (max === undefined || n <= number(max)) };
    }
    case "email": return { valid: email(value) };
    case "not": return !coerceDynamicBoolean(value);
    case "formatCurrency":
    case "formatNumber": {
      if (decimals !== undefined && !Number.isInteger(decimals)) invalid();
      const digits = decimals as number | undefined;
      return new Intl.NumberFormat(locale, {
        useGrouping: grouping === undefined || coerceDynamicBoolean(grouping),
        ...(digits !== undefined && { minimumFractionDigits: digits, maximumFractionDigits: digits }),
        ...(name === "formatCurrency" && { style: "currency", currency: string(fields.currency) }),
      }).format(number(value));
    }
    case "formatDate": return formatDate(value, string(fields.format), locale, timeZone);
    case "pluralize": {
      const count = number(value ?? fields.count);
      const fallback = string(fields.other);
      const exact = count === 0 ? fields.zero : count === 1 ? fields.one : count === 2 ? fields.two : undefined;
      return string(exact ?? fields[new Intl.PluralRules(locale).select(count)] ?? fallback);
    }
    case "openUrl":
      await openUrl(string(fields.url), navigation, options.urlPolicy);
      return undefined;
  }
}
