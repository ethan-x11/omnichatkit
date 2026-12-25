import { expect, expectTypeOf, test, vi } from "vitest";
import type { A2UISurfaceState } from "../../../../src/a2ui";
import {
  createApiSessionAdapter, createDisabledSessionAdapter, createMemorySessionAdapter, createSessionController,
  type SessionCreateInput, type SessionStorageAdapter, type SurfaceState,
} from "../../../../src/core";

const input: SessionCreateInput = { title: "My trip", createdAtMs: 1, updatedAtMs: 1, tags: [], pinned: false,
  archived: false, modelId: null, modelParameters: {} };
const surface = (surfaceId: string, city = "Austin"): SurfaceState => ({
  surfaceId, catalogId: "urn:basic", sendDataModel: true, dataModel: { trip: { city } },
  componentsById: new Map([["root", { id: "root", component: "Text", text: "Trip" }]]),
});

test("the processor's surface state is what session storage saves", () => {
  expectTypeOf<A2UISurfaceState>().toExtend<SurfaceState>();
  expectTypeOf<SurfaceState>().toExtend<A2UISurfaceState>();
});

test.each([createMemorySessionAdapter, createDisabledSessionAdapter])(
  "local storage replaces and removes surfaces by ID without a new session version", async create => {
    const adapter = create();
    const row = await adapter.create(input, "a");
    const form = surface("form");
    await adapter.saveSurfaces(row.id, { surfaces: [form, surface("card")], removedIds: [] });
    form.dataModel.trip = "changed later";
    const saved = await adapter.get(row.id);
    expect(saved).toEqual({ session: row, messages: [], surfaces: [surface("form"), surface("card")] });
    (saved?.surfaces?.[0]?.dataModel.trip as { city: string }).city = "changed by the reader";
    expect((await adapter.get(row.id))?.surfaces?.[0]).toEqual(surface("form"));

    await adapter.saveSurfaces(row.id, { surfaces: [surface("form", "Oslo")], removedIds: ["card", "unknown"] });
    expect((await adapter.get(row.id))?.surfaces).toEqual([surface("form", "Oslo")]);
    await adapter.saveSurfaces(row.id, { surfaces: [], removedIds: ["form"] });
    expect(await adapter.get(row.id)).toEqual({ session: row, messages: [] });
    await expect(adapter.saveSurfaces("missing", { surfaces: [form], removedIds: [] })).rejects.toThrow(/session/i);
  });

test("the API adapter sends surfaces only when asked to, as plain JSON, and repeats a busy request", async () => {
  vi.useFakeTimers();
  try {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(createApiSessionAdapter({ baseUrl: "/api/sessions", fetch })).not.toHaveProperty("saveSurfaces");
    const adapter = createApiSessionAdapter({ baseUrl: "/api/sessions", fetch, saveSurfaces: true });
    const saved = adapter.saveSurfaces?.("s/1", { surfaces: [surface("form")], removedIds: ["card"] });
    await vi.advanceTimersByTimeAsync(500);
    await saved;
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetch.mock.calls) {
      expect([url, init?.method]).toEqual(["/api/sessions/s%2F1/surfaces", "PATCH"]);
      expect(new Headers(init?.headers).has("If-Match")).toBe(false);
      expect(JSON.parse(init?.body as string)).toEqual({ removedIds: ["card"], surfaces: [{
        ...surface("form"), componentsById: { root: { id: "root", component: "Text", text: "Trip" } },
      }] });
    }
    fetch.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(adapter.saveSurfaces?.("s", { surfaces: [], removedIds: ["a"] })).rejects.toMatchObject({ status: 500 });
  } finally {
    vi.useRealTimers();
  }
});

test("a save outlives the page unless it is larger than browsers allow", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
  const adapter = createApiSessionAdapter({ baseUrl: "/api/sessions", fetch, saveSurfaces: true });
  await adapter.saveSurfaces?.("s", { surfaces: [surface("form")], removedIds: [] });
  await adapter.saveSurfaces?.("s", { surfaces: [surface("form", "東".repeat(22000))], removedIds: [] });
  expect(fetch.mock.calls.map(([, init]) => init?.keepalive)).toEqual([true, undefined]);
});

test("a copied chat keeps its surfaces, and a retry never copies the messages twice", async () => {
  const adapter = createMemorySessionAdapter();
  const a = createSessionController({ adapter });
  const b = createSessionController({ adapter });
  await a.createSession();
  await a.submitPrompt("First");
  const id = a.getState().session?.id ?? "";
  await adapter.saveSurfaces(id, { surfaces: [surface("form")], removedIds: [] });
  await b.switchSession(id);
  await a.updateSession({ pinned: true });
  await expect(b.submitPrompt("Mine")).rejects.toThrow(/conflict/i);
  const save = vi.spyOn(adapter, "saveSurfaces").mockRejectedValueOnce(new Error("offline"));
  await expect(b.resolveConflict("fork")).rejects.toThrow();
  await b.retry();
  const { session, messages, surfaces } = b.getState();
  expect(session?.id).not.toBe(id);
  expect(messages).toHaveLength(2);
  expect(surfaces).toEqual([surface("form")]);
  expect(await adapter.get(session?.id ?? "")).toMatchObject({ messages, surfaces });
  expect(save).toHaveBeenCalledTimes(2);
  expect((await adapter.list({ limit: 5 })).sessions).toHaveLength(2);
});

test("a copied chat works with storage that keeps no surfaces", async () => {
  const adapter: SessionStorageAdapter = { ...createMemorySessionAdapter() };
  delete adapter.saveSurfaces;
  const a = createSessionController({ adapter });
  const b = createSessionController({ adapter });
  await a.createSession();
  await a.submitPrompt("First");
  await b.switchSession(a.getState().session?.id ?? "");
  await a.updateSession({ pinned: true });
  await expect(b.submitPrompt("Mine")).rejects.toThrow(/conflict/i);
  await b.resolveConflict("fork");
  expect(b.getState().messages).toHaveLength(2);
});
