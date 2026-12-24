import type { ValidationError } from "../../a2ui/schemas/generated/validators";
import type { A2UIAgentToRendererMessage } from "../../a2ui/validation/types";
import type { MacroExpander } from "../macros";
import { InferenceValidationError, message } from "./message";

export interface ValidationRetryOptions {
  macroExpander?: MacroExpander;
  /** Number of corrections after the initial attempt. Defaults to 2, capped at 2. */
  maxRetries?: number;
  /** Return a replacement envelope or batch, optionally encoded as JSON. */
  retry?: (feedback: { attempt: number; errors: readonly ValidationError[] }) => unknown;
}

/** Validate a whole frame before yielding any part of it. Only schema/JSON failures are retried. */
export async function validateWithRetry(
  value: unknown, options: ValidationRetryOptions = {},
): Promise<A2UIAgentToRendererMessage[]> {
  const { macroExpander, retry, maxRetries = 2 } = options;
  if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 2) throw new RangeError("Invalid maxRetries");
  for (let attempt = 0; ; attempt++) {
    try {
      if (typeof value === "string") {
        try {
          value = JSON.parse(value) as unknown;
        } catch {
          throw new InferenceValidationError();
        }
      }
      // Materialize holes from host-provided arrays so every slot is validated.
      const batch: unknown[] = Array.isArray(value) ? Array.from(value) : [value];
      if (!batch.length) throw new InferenceValidationError();
      return macroExpander ? macroExpander.transformBatch(batch) : batch.map(message);
    } catch (error) {
      if (!(error instanceof InferenceValidationError) || !retry || attempt >= maxRetries) throw error;
      value = await retry({ attempt: attempt + 1, errors: error.errors });
    }
  }
}
