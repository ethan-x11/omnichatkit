export * from "./validation";
export { readDataModel, updateDataModel, type DataModel, type DataModelLimits } from "./data-model/pointer";
export { SurfaceDataModel, type SurfaceSnapshot } from "./data-model/surface";
export { A2UIMessageProcessor, type A2UISurface, type ProcessorOptions } from "./processor";
export type { ActionMetadata, RendererFunction } from "./processor/functions";
export { basicCatalogId } from "./functions/basic";
export * from "./catalog-registry";
export { coerceDynamicBoolean, type ValidationResult } from "./expressions/coercion";
export { evaluateBasicFunction, evaluateCheckRule, evaluateDynamic, type ExpressionContext } from "./expressions/evaluate";
export type { BasicNavigation, UrlPolicy } from "./functions/navigation";
export { parseFormatString, type FormatPart } from "./expressions/format-string";
export { validateSafePortableRegex } from "./security/regex-guard";
export { sanitizeMediaUrl } from "./security/media-url";

/** @internal Entry identifier used by import smoke tests. */
export const __entry = "omnichatkit/a2ui";
