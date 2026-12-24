import { validateAgentToRenderer } from "../../a2ui/schemas/generated/server";
import type { ValidationError } from "../../a2ui/schemas/generated/validators";
import { isJson } from "../../a2ui/validation/json";
import type { A2UIAgentToRendererMessage } from "../../a2ui/validation/types";

export class InferenceValidationError extends TypeError {
  constructor(readonly errors: readonly ValidationError[] = [
    { keyword: "json", instancePath: "", schemaPath: "#", params: {}, message: "Expected A2UI JSON" },
  ]) {
    super("Invalid A2UI agent message");
  }
}

export function message(value: unknown): A2UIAgentToRendererMessage {
  if (!isJson(value)) throw new InferenceValidationError();
  if (!validateAgentToRenderer(value)) {
    // Ajv replaces the diagnostics on the next call. Capture this attempt before awaiting the host.
    throw new InferenceValidationError(validateAgentToRenderer.errors ?? undefined);
  }
  return value as A2UIAgentToRendererMessage;
}
