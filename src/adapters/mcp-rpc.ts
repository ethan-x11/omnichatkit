import type { A2UIOutboundMetadata, TransportSignal } from "../core/transport";
import { frameLimit, openPost, type HttpOptions } from "./http";
import { extension, record } from "./mcp-content";
import { parseJSON, readJSON, readSSE } from "./sse";

const version = "2026-07-28";

function response(value: unknown, id: string) {
  if (!record(value) || value.jsonrpc !== "2.0" || value.id !== id) throw new Error("Invalid MCP response ID");
  if (record(value.error) && Number.isInteger(value.error.code)) {
    throw new Error("MCP RPC error (" + String(value.error.code) + ")");
  }
  const result = value.result;
  if (!record(result) || result.isError === true || (result.resultType !== undefined && result.resultType !== "complete")) {
    throw new Error("MCP request did not complete");
  }
  return result;
}

/** Correlate one stateless request. Streaming servers may send progress before the response. */
export function createRpc(options: HttpOptions) {
  const limit = frameLimit(options);
  let sequence = 0;

  return async function rpc(
    method: "server/discover" | "tools/list" | "tools/call" | "resources/read",
    params: Record<string, unknown>, rendererCapabilities: A2UIOutboundMetadata,
    signal?: TransportSignal, model?: unknown,
  ) {
    const id = "rpc-" + String(++sequence);
    const name = params.name ?? params.uri;
    const headers = {
      ...options.headers, "MCP-Protocol-Version": version, "Mcp-Method": method,
      ...(typeof name === "string" && { "Mcp-Name": name }),
    };
    const meta = {
      "io.modelcontextprotocol/protocolVersion": version,
      "io.modelcontextprotocol/clientInfo": { name: "omnichatkit", version: "1.0.0" },
      "io.modelcontextprotocol/clientCapabilities": { extensions: { [extension]: { rendererCapabilities } } },
      ...(model !== undefined && { "org.a2ui/rendererDataModel": model }),
    };
    const payload = { jsonrpc: "2.0", id, method, params: { ...params, _meta: meta } };
    for await (const { chunks, sse } of openPost("MCP", { ...options, headers }, payload, signal, "auto")) {
      if (!sse) return response(await readJSON(chunks, limit), id);
      for await (const { data } of readSSE(chunks, limit)) {
        if (!data) continue;
        const value = parseJSON(data);
        if (record(value) && value.id === undefined && typeof value.method === "string") continue;
        return response(value, id);
      }
    }
    throw new Error("Missing MCP response");
  };
}
