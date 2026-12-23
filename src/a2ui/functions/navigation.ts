/** Supplied by the host for a user action only. The engine never accesses the DOM. */
export interface BasicNavigation {
  sessionId: string;
  isActive(): boolean;
  open(url: string, target: "_blank", features: "noopener,noreferrer"): void;
  telemetry?: {
    recordAudit?(event: {
      timestamp: number; sessionId: string; actor: string; eventType: "openUrl"; payloadHash: string;
    }): void;
  };
}

export type UrlPolicy = (url: string, context: { sessionId: string }) => boolean;

export async function openUrl(source: string, host?: BasicNavigation, policy?: UrlPolicy) {
  const text = source.trim();
  if (!host?.isActive() || !/^https?:\/\/[^/\\]/i.test(text) || /[\\\s]/.test(text)) {
    throw new Error("Navigation blocked");
  }
  const url = new URL(text);
  const { sessionId, telemetry } = host;
  if (url.username || url.password) throw new Error("Navigation blocked");
  const allowed: unknown = policy ? policy(url.href, { sessionId }) : true;
  if (allowed !== true) {
    throw new Error("Navigation blocked");
  }
  host.open(url.href, "_blank", "noopener,noreferrer");
  if (telemetry?.recordAudit) {
    const timestamp = Date.now();
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url.href));
    const payloadHash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
    telemetry.recordAudit(Object.freeze({ timestamp, sessionId, actor: "user", eventType: "openUrl", payloadHash }));
  }
}
