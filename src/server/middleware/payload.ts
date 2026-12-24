import { validateRendererToAgent } from "../../a2ui/schemas/generated/renderer";

const mediaType = "application/a2ui+json";
const modelKeys = ["model", "modelId"];
const tools = new Map([
  ["a2ui_action", "action"], ["a2ui_error", "error"],
  ["a2ui_call_function", "callAgentFunction"], ["a2ui_function_response", "rendererFunctionResponse"],
]);

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validEnvelopes(value: unknown) {
  return Array.isArray(value) ? value.length > 0 && value.every(validateRendererToAgent) : validateRendererToAgent(value);
}

function validMessage(value: unknown) {
  if (!record(value)) return true;
  if ("action" in value || "callAgentFunction" in value || "rendererFunctionResponse" in value ||
      "error" in value || value.version === "1.0") return validateRendererToAgent(value);
  if ("envelope" in value && !validateRendererToAgent(value.envelope)) return false;

  const { params } = value;
  if (!record(params)) return true;
  // MCP sends the envelope payload as tool arguments, without its discriminator.
  if (value.method === "tools/call" && typeof params.name === "string") {
    const kind = tools.get(params.name);
    if (kind) return validateRendererToAgent({ version: "1.0", [kind]: params.arguments });
  }
  // Only the A2UI data parts of an A2A message are renderer envelopes.
  const { message } = params;
  if (record(message) && Array.isArray(message.parts)) {
    for (const part of message.parts) {
      if (record(part) && record(part.metadata) && part.metadata.mimeType === mediaType &&
          !validEnvelopes(part.data)) return false;
    }
  }
  return true;
}

function failure(status: number, error: string) {
  return Response.json({ error }, { status });
}

async function readBody(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  let bytes = new Uint8Array(0);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, size);
      const next = size + value.byteLength;
      if (next > limit) {
        await reader.cancel();
        return failure(413, "Payload too large");
      }
      // Bound memory even for a long sequence of tiny chunks.
      if (next > bytes.length) {
        const larger = new Uint8Array(Math.min(limit, Math.max(next, bytes.length * 2)));
        larger.set(bytes);
        bytes = larger;
      }
      bytes.set(value, size);
      size = next;
    }
  } finally {
    reader.releaseLock();
  }
}

export function payloadGuard(limit = 2 * 1024 * 1024, allowedModels?: readonly string[]) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError("Invalid maxBodyBytes");
  if (allowedModels !== undefined && (!Array.isArray(allowedModels) ||
      !allowedModels.every(model => typeof model === "string" && model.trim()))) {
    throw new TypeError("Invalid allowedModels");
  }
  const models = allowedModels && new Set(allowedModels);
  const permitted = (model: unknown) => typeof model === "string" && models?.has(model);
  function allowed(value: unknown) {
    return !record(value) || modelKeys.every(key => !(key in value) || permitted(value[key]));
  }
  return async (request: Request) => {
    const { headers, body } = request;
    if (Number(headers.get("content-length")) > limit) return failure(413, "Payload too large");
    if (models) {
      const query = new URL(request.url).searchParams;
      if (modelKeys.some(key => !query.getAll(key).every(permitted))) return failure(403, "Model not allowed");
    }
    if (!body) return null;
    const encoding = headers.get("content-encoding");
    if (encoding && encoding.toLowerCase() !== "identity") return failure(415, "Unsupported content encoding");

    try {
      const bytes = await readBody(body, limit);
      if (bytes instanceof Response) return bytes;
      const type = headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
      const json = type === "application/json" || type?.endsWith("+json");
      // Also inspect JSON sent as plain text. Preserve the original bytes for forwarding.
      if (!json) {
        // A JSON object, array or UTF-8 BOM can start an undeclared envelope.
        const first = bytes.find(byte => byte > 0x20);
        if (first !== 0x7b && first !== 0x5b && first !== 0xef) return models ? failure(415, "Expected JSON") : bytes;
      }
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const data: unknown = JSON.parse(text);
      if (type === mediaType && !validEnvelopes(data)) return failure(400, "Invalid A2UI envelope");
      for (const item of Array.isArray(data) ? data : [data]) {
        if (models && (!allowed(item) || (record(item) && !allowed(item.forwardedProps)))) {
          return failure(403, "Model not allowed");
        }
        if (type !== mediaType && !validMessage(item)) return failure(400, "Invalid A2UI envelope");
      }
      return bytes;
    } catch {
      return failure(400, "Invalid request body");
    }
  };
}
