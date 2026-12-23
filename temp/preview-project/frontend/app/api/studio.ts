/** Only server routes can access the local inference credential. */
export async function studio(path: "/api/v1/models" | "/v1/chat/completions", signal: AbortSignal, body?: unknown) {
  const key = process.env.LM_STUDIO_API_KEY;
  const origin = process.env.LM_STUDIO_BASE_URL ?? "http://127.0.0.1:1234";
  const response = await fetch(new URL(path, origin), {
    cache: "no-store", redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(body ? 120000 : 5000)]),
    headers: { ...(key && { Authorization: "Bearer " + key }), "Content-Type": "application/json" },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error("LM Studio returned " + response.status);
  return response.json();
}
