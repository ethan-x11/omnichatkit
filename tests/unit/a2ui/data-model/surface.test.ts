import { expect, test, vi } from "vitest";
import { SurfaceDataModel, type DataModel } from "../../../../src/a2ui";

test("each surface owns its input, snapshots, updates and subscriptions", () => {
  const seed = { trip: { cities: ["Kyoto"] }, info: { source: "rail" } };
  const a = new SurfaceDataModel(seed);
  const b = new SurfaceDataModel(seed);
  const other = vi.fn();
  b.subscribe("/trip", other);
  seed.trip.cities.push("Nara");
  const before = a.getSnapshot();
  expect(before).not.toBe(b.getSnapshot());
  expect(before.trip).not.toBe(b.getSnapshot().trip);
  expect(Object.isFrozen(before)).toBe(true);
  expect(Object.isFrozen(a.read("/trip/cities"))).toBe(true);
  expect(a.read("/trip/cities")).toEqual(["Kyoto"]);
  const cities = ["Osaka"];
  a.update({ path: "/trip/cities", value: cities });
  cities[0] = "Tokyo";
  expect(a.read("/trip/cities/0")).toBe("Osaka");
  expect(a.getSnapshot().info).toBe(before.info);
  expect(before.trip).toEqual({ cities: ["Kyoto"] });
  expect(b.read("/trip/cities/0")).toBe("Kyoto");
  expect(other).not.toHaveBeenCalled();
});

test("exact, ancestor, descendant and root listeners see the committed model once each", () => {
  const surface = new SurfaceDataModel();
  const calls: unknown[][] = [];
  for (const path of ["", "/", "/trip", "/trip/city", "/trip/city/name", "/trip/city/", "/trips", "/trip/cityId", "/trip/date"]) {
    surface.subscribe(path, () => { calls.push([path, surface.read("/trip/city/name")]); });
  }
  surface.update({ path: "/trip/city", value: { name: "Osaka" } });
  const related = ["", "/", "/trip", "/trip/city", "/trip/city/name", "/trip/city/"];
  expect(calls).toEqual(related.map(path => [path, "Osaka"]));
  calls.length = 0;
  surface.update({ path: "/trip/city", value: null });
  expect(calls).toEqual(related.map(path => [path, undefined]));
  calls.length = 0;
  surface.update({ value: { trip: { city: { name: "Kobe" } } } });
  expect(calls).toHaveLength(9);
  calls.length = 0;
  surface.update({ path: "/", value: null });
  expect(calls).toHaveLength(9);
  expect(surface.getSnapshot()).toEqual({});
});

test("escaped names, array indices and empty tokens retain pointer boundaries", () => {
  const surface = new SurfaceDataModel({ "a/b": { "~": [0, 1] } });
  const related = vi.fn();
  const unrelated = vi.fn();
  surface.subscribe("/a~1b/~0/1", related);
  surface.subscribe("/a/b/~0/1", unrelated);
  surface.subscribe("/a~1b/~0/10", unrelated);
  surface.subscribe("/a~1b/~0/0", unrelated);
  surface.update({ path: "/a~1b/~0/1", value: 2 });
  expect(related).toHaveBeenCalledTimes(1);
  expect(unrelated).not.toHaveBeenCalled();
  surface.subscribe("//x", related);
  surface.subscribe("/x", unrelated);
  surface.update({ path: "//x", value: true });
  expect(related).toHaveBeenCalledTimes(2);
  expect(unrelated).not.toHaveBeenCalled();
});

test("subscriptions are independent, removable during delivery and safe to unsubscribe twice", () => {
  const surface = new SurfaceDataModel();
  const listener = vi.fn();
  const late = vi.fn();
  const stop = surface.subscribe("/x", listener);
  surface.subscribe("/x", listener);
  stop();
  stop();
  const remove = surface.subscribe("/x", () => {
    cancel();
    surface.subscribe("/x", late);
  });
  const cancel = surface.subscribe("/x", listener);
  surface.update({ path: "/x", value: false });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(late).not.toHaveBeenCalled();
  remove();
  surface.update({ path: "/x", value: true });
  expect(listener).toHaveBeenCalledTimes(2);
  expect(late).toHaveBeenCalledTimes(1);
});

test("invalid subscriptions, rejected writes and no-ops leave state and listeners untouched", () => {
  const limits = { maxDepth: 2, maxDataModelBytes: 20 };
  const surface = new SurfaceDataModel({ x: 1 }, limits);
  const before = surface.getSnapshot();
  limits.maxDepth = 20;
  const listener = vi.fn();
  surface.subscribe("/", listener);
  for (const path of ["/missing/__proto__", "/bad~", "/a/b/c"]) {
    expect(() => surface.subscribe(path, listener)).toThrow();
    expect(() => { surface.update({ path, value: 2 }); }).toThrow();
  }
  expect(() => { surface.update({ path: "/x", value: "x".repeat(25) }); }).toThrow(RangeError);
  expect(() => new SurfaceDataModel({ a: { b: 2 } }, { maxDepth: 1 })).toThrow(RangeError);
  const cyclic: DataModel = {};
  cyclic.x = cyclic;
  expect(() => new SurfaceDataModel(cyclic)).toThrow(TypeError);
  surface.update({ path: "/x", value: 1 });
  surface.update({ path: "/missing", value: null });
  expect(surface.getSnapshot()).toBe(before);
  expect(listener).not.toHaveBeenCalled();
});

test("a failing listener does not prevent other callbacks or roll back a committed change", () => {
  const surface = new SurfaceDataModel();
  const other = vi.fn();
  surface.subscribe("/x", () => { throw new Error("listener failed"); });
  surface.subscribe("/", other);
  expect(() => { surface.update({ path: "/x", value: 1 }); }).toThrow(AggregateError);
  expect(other).toHaveBeenCalledOnce();
  expect(surface.read("/x")).toBe(1);
});

test("disposing clears data and listeners, including pending callbacks during notification", () => {
  const surface = new SurfaceDataModel({ private: true });
  const listener = vi.fn();
  surface.subscribe("/", () => { surface.dispose(); });
  const stop = surface.subscribe("/", listener);
  surface.update({ path: "/x", value: 2 });
  expect(listener).not.toHaveBeenCalled();
  stop();
  surface.dispose();
  expect(surface.getSnapshot()).toEqual({});
  expect(surface.read("/private")).toBeUndefined();
  expect(() => { surface.update({ value: {} }); }).toThrow(/disposed/);
  expect(() => surface.subscribe("/", listener)).toThrow(/disposed/);
});
