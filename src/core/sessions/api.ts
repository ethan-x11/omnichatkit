import { scheduleRetry } from "../stream/scheduler";
import { readPage, readSession, readSnapshot, readVersion } from "./api-response";
import { plainSurface } from "./export";
import type { SessionStorageAdapter } from "./types";

type Signal = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : { readonly aborted: boolean };
interface HttpResponse {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}
type HttpFetch = (url: string, init: {
  method: string;
  signal: Signal;
  headers: Record<string, string>;
  body?: string;
  cache: "no-store";
  redirect: "error";
  keepalive?: boolean;
}) => Promise<HttpResponse>;

const host = globalThis as unknown as {
  fetch: HttpFetch;
  AbortController: new () => { signal: Signal; abort(): void };
};

export interface ApiSessionAdapterOptions {
  /** Collection URL including the sessions path, e.g. /api/sessions. */
  baseUrl: string;
  headers?: Readonly<Record<string, string>>;
  fetch?: HttpFetch;
  /** Per attempt, including the response body. Defaults to 15 seconds. */
  timeoutMs?: number;
  /** Set true when your server has the PATCH /:id/surfaces route, so that A2UI surfaces return with their chat. */
  saveSurfaces?: boolean;
}

function path(id: string) {
  if (!id.trim() || id === "." || id === "..") throw new Error("Invalid session ID");
  return "/" + encodeURIComponent(id);
}

interface RequestOptions {
  payload?: unknown;
  key?: string;
  etag?: string | undefined;
  /** Finishes the request even if the page closes. */
  outlive?: boolean;
}

const delays = [500, 1000, 2000];

/**
 * GET the collection for a SessionPage, POST a SessionCreateInput for a SessionRecord.
 * GET /:id returns a SessionSnapshot (surface maps as objects), PATCH returns a SessionRecord.
 * POST /:id/messages accepts { messages } and returns a version or 204. DELETE /:id needs no body.
 * With saveSurfaces, PATCH /:id/surfaces accepts { surfaces, removedIds } and returns any successful status.
 */
export function createApiSessionAdapter(options: ApiSessionAdapterOptions): SessionStorageAdapter {
  const { timeoutMs = 15000 } = options;
  const base = options.baseUrl.trim().replace(/\/+$/, "");
  if (!base || /[?#]/.test(base) || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) {
    throw new Error("Invalid session API URL or timeout");
  }

  async function request(method: string, suffix: string, { payload, key, etag, outlive }: RequestOptions = {}) {
    const headers: Record<string, string> = { ...options.headers, Accept: "application/json" };
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    if (key !== undefined) {
      if (!key.trim()) throw new Error("Missing idempotency key");
      headers["Idempotency-Key"] = key;
    }
    if (etag !== undefined) headers["If-Match"] = etag;
    const body = payload === undefined ? undefined : JSON.stringify(payload);
    const content = body === undefined ? {} :
      // Browsers refuse more than 64 KB with keepalive, and a character takes up to 3 bytes.
      { body, ...(outlive && body.length <= 20000 && { keepalive: true }) };
    const url = base + suffix;

    async function attempt(signal: Signal) {
      const init = { method, signal, headers, ...content, cache: "no-store", redirect: "error" } as const;
      const response = await (options.fetch ? options.fetch(url, init) : host.fetch(url, init));
      const { status } = response;
      if (status < 200 || status >= 300) return { status };
      const raw = status === 204 || method === "DELETE" ? "" : await response.text();
      let data: unknown;
      if (raw) {
        try {
          data = JSON.parse(raw);
        } catch {
          throw new Error("Invalid session API JSON");
        }
      }
      return { status, data, etag: response.headers.get("ETag") ?? undefined };
    }

    for (let index = 0; ; index++) {
      const controller = new host.AbortController();
      let cancel: () => void;
      const timeout = new Promise<never>((_resolve, reject) => {
        cancel = scheduleRetry(() => { reject(new Error("Session request timeout")); }, timeoutMs);
      });
      const result = await Promise.race([attempt(controller.signal), timeout]).finally(() => {
        cancel();
        controller.abort();
      });
      if (result.status >= 200 && result.status < 300) return result;
      const delay = delays[index];
      if (delay === undefined || (result.status !== 429 && result.status !== 503)) {
        throw Object.assign(new Error("Session request failed (HTTP " + String(result.status) + ")"), {
          status: result.status,
        });
      }
      await new Promise<void>(resolve => { scheduleRetry(resolve, delay); });
    }
  }

  return {
    mode: "api",
    async list({ limit, cursor, query, archived, tag }) {
      if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid session page limit");
      const params = Object.entries({ limit, cursor, query, archived, tag })
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => key + "=" + encodeURIComponent(String(value)));
      return readPage((await request("GET", "?" + params.join("&"))).data);
    },
    async get(id) {
      try {
        const result = await request("GET", path(id));
        return readSnapshot(result.data, id, result.etag);
      } catch (error) {
        if (error instanceof Error && "status" in error && error.status === 404) return null;
        throw error;
      }
    },
    async create(payload, key) {
      const result = await request("POST", "", { payload, key });
      return readSession(result.data, result.etag);
    },
    async update(id, payload, etag) {
      const result = await request("PATCH", path(id), { payload, etag });
      return readSession(result.data, result.etag, id);
    },
    async delete(id, etag) {
      await request("DELETE", path(id), { etag });
    },
    async appendMessages(id, messages, etag) {
      if (messages.some(message => message.sessionId !== id || !message.id.trim())) {
        throw new Error("Invalid session message");
      }
      // A retried POST must be deduplicated even if the first attempt committed before returning 503.
      const key = "append:" + [id, ...messages.map(message => message.id)].map(encodeURIComponent).join(":");
      const result = await request("POST", path(id) + "/messages", { payload: { messages }, etag, key });
      return readVersion(result.data, result.etag);
    },
    ...(options.saveSurfaces && {
      async saveSurfaces(id, { surfaces, removedIds }) {
        await request("PATCH", path(id) + "/surfaces", {
          payload: { surfaces: surfaces.map(plainSurface), removedIds }, outlive: true,
        });
      },
    } satisfies Pick<SessionStorageAdapter, "saveSurfaces">),
  };
}
