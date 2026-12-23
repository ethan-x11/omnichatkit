export type ValidationResult = {
  valid: boolean;
  code?: string;
  message?: string;
  severity?: "error" | "warning" | "info";
};

function isResult(value: unknown): value is { valid: boolean } & Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && "valid" in value && typeof value.valid === "boolean";
}

export function coerceDynamicBoolean(value: unknown): boolean {
  if (isResult(value)) return value.valid;
  if (typeof value === "string") return value.trim().toLowerCase() === "true";
  return value === true || (Number.isFinite(value) && value !== 0);
}

export function checkResult(value: unknown, fallback = "Validation failed"): ValidationResult {
  const result: ValidationResult = { valid: coerceDynamicBoolean(value) };
  if (isResult(value)) {
    if (typeof value.code === "string") result.code = value.code;
    if (typeof value.message === "string") result.message = value.message;
    if (value.severity === "warning" || value.severity === "info" || value.severity === "error") {
      result.severity = value.severity;
    }
  }
  if (!result.valid) {
    result.message ??= fallback;
    result.severity ??= "error";
  }
  return result;
}
