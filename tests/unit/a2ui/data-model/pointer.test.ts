import { expect, test } from "vitest";
import { readDataModel, updateDataModel, type A2UIValue, type DataModel } from "../../../../src/a2ui";

test("absolute pointers preserve literal keys, empty segments and single-pass escapes", () => {
  const model = { "a/b": { "~": { "": 0 } }, "~1": false, "%2F": "", "雪": null };
  expect(readDataModel(model, "/a~1b/~0/")).toBe(0);
  expect(readDataModel(model, "/~01")).toBe(false);
  expect(readDataModel(model, "/%2F")).toBe("");
  expect(readDataModel(model, "/雪")).toBeNull();
  expect(readDataModel(model, "/missing")).toBeUndefined();
  expect(readDataModel(model, "/雪/missing")).toBeUndefined();
  expect(readDataModel(model, "/toString")).toBeUndefined();
  const next = updateDataModel(model, { path: "/a~1b/~0/", value: 5 });
  expect(readDataModel(next, "/a~1b/~0/")).toBe(5);
  expect(readDataModel(model, "/a~1b/~0/")).toBe(0);
});

test("omitted, slash and empty pointers address the complete object model", () => {
  const model = { city: "Kyoto" };
  expect(readDataModel(model)).toEqual(model);
  expect(updateDataModel(model, { value: { next: true } })).toEqual({ next: true });
  for (const path of ["", "/"]) {
    expect(readDataModel(model, path)).toEqual(model);
    expect(updateDataModel(model, { path, value: null })).toEqual({});
    expect(updateDataModel(model, { path, value: { items: [null] } })).toEqual({ items: [null] });
    for (const value of [false, 1, "string", []]) {
      expect(() => updateDataModel(model, { path, value })).toThrow(TypeError);
    }
  }
  expect(() => updateDataModel(model, { path: "/city" } as never)).toThrow(TypeError);
  expect(() => updateDataModel(model, { path: "/city", value: undefined } as never)).toThrow(TypeError);
});

test("writes create missing objects and null deletes a key without mutating the previous model", () => {
  const first = updateDataModel({}, { path: "/trip/0/stop~1name", value: "Kyoto" });
  expect(first).toEqual({ trip: { "0": { "stop/name": "Kyoto" } } });
  const next = updateDataModel(first, { path: "/trip/0/stop~1name", value: null });
  expect(next).toEqual({ trip: { "0": {} } });
  expect(readDataModel(first, "/trip/0/stop~1name")).toBe("Kyoto");
  expect(updateDataModel(next, { path: "/unknown/leaf", value: null })).toEqual(next);
  expect(updateDataModel(first, { path: "/trip/0/stop~1name/x", value: null })).toEqual(first);
  expect(() => updateDataModel(first, { path: "/trip/0/stop~1name/x", value: 1 })).toThrow(TypeError);
});

test("array writes use canonical indices, append at length, and compact on deletion", () => {
  const model = { stops: [{ city: "Kyoto" }, { city: "Nara" }] };
  const next = updateDataModel(model, { path: "/stops/1/city", value: "Osaka" });
  expect(readDataModel(next, "/stops/1/city")).toBe("Osaka");
  expect(model.stops[1]?.city).toBe("Nara");
  const appended = updateDataModel(next, { path: "/stops/2", value: false });
  expect(updateDataModel(appended, { path: "/stops/0", value: null })).toEqual({ stops: [{ city: "Osaka" }, false] });
  expect(readDataModel(next, "/stops/2")).toBeUndefined();
  expect(updateDataModel(next, { path: "/stops/9", value: null })).toEqual(next);
  expect(() => updateDataModel(next, { path: "/stops/999999999", value: 1 })).toThrow(RangeError);
  for (const key of ["-", "01", "-1", "1e0", "length", "0.1", ""]) {
    const path = "/stops/" + key;
    expect(() => readDataModel(next, path)).toThrow();
    expect(() => updateDataModel(next, { path, value: 0 })).toThrow();
  }
});

test("rejects malformed and unsafe segments even beyond a missing parent", () => {
  for (const path of ["relative", "#/foo", "/bad~", "/missing/~2", "/a/~~0", null as never]) {
    expect(() => readDataModel({}, path)).toThrow(TypeError);
    expect(() => updateDataModel({}, { path, value: null })).toThrow(TypeError);
  }
  for (const key of ["__proto__", "prototype", "constructor"]) {
    const path = "/missing/" + key + "/city";
    expect(() => readDataModel({}, path)).toThrow(TypeError);
    expect(() => updateDataModel({}, { path, value: true })).toThrow(TypeError);
    expect(() => updateDataModel({}, { path, value: null })).toThrow(TypeError);
    expect(() => updateDataModel({}, { value: { nested: [{ [key]: {} }] } })).toThrow(TypeError);
  }
  expect(Object.hasOwn(Object.prototype, "city")).toBe(false);
});

test("measures the complete serialized UTF-8 model, including escapes, arrays and punctuation", () => {
  const model = { "旅": ["雪é", "😀", "\ud800", "\n", true, null, 2.5], empty: {} };
  const size = new TextEncoder().encode(JSON.stringify(model)).length;
  expect(updateDataModel({}, { value: model }, { maxDataModelBytes: size })).toEqual(model);
  expect(() => updateDataModel({}, { value: model }, { maxDataModelBytes: size - 1 })).toThrow(RangeError);
  expect(() => updateDataModel(model, { path: "/x", value: 1 }, { maxDataModelBytes: size })).toThrow(RangeError);
  expect(updateDataModel(model, { path: "/旅", value: null }, { maxDataModelBytes: 12 })).toEqual({ empty: {} });
  expect(model.旅).toHaveLength(7);
  const text = "x".repeat(2 * 1024 * 1024 - 8);
  expect(updateDataModel({}, { path: "/x", value: text }).x === text).toBe(true);
  expect(() => updateDataModel({}, { path: "/x", value: text + "x" })).toThrow(RangeError);
});

test("limits both pointer depth and the combined depth of inserted data", () => {
  const path = "/x".repeat(32);
  const model = updateDataModel({}, { path, value: 0 });
  expect(readDataModel(model, path)).toBe(0);
  expect(() => readDataModel({}, path + "/x")).toThrow(RangeError);
  expect(() => updateDataModel({}, { path: path + "/x", value: null })).toThrow(RangeError);
  expect(() => updateDataModel({}, { path, value: [false] })).toThrow(RangeError);
  expect(() => updateDataModel({}, { path: "/x", value: { y: 1 } }, { maxDepth: 1 })).toThrow(RangeError);
  expect(() => readDataModel(model, "/x/x", { maxDepth: 1 })).toThrow(RangeError);
  for (const limit of [0, -1, 1.5, NaN, Infinity]) {
    expect(() => updateDataModel({}, { value: null }, { maxDataModelBytes: limit })).toThrow(RangeError);
    expect(() => readDataModel({}, "/", { maxDepth: limit })).toThrow(RangeError);
  }
});

test("refuses non-JSON updates without changing the original", () => {
  const cyclic: DataModel = {};
  cyclic.self = cyclic;
  const model = { x: 1 };
  const invalid: unknown[] = [NaN, Infinity, 1n, new Date(0), { missing: undefined }, Array(2), cyclic];
  for (const value of invalid) {
    expect(() => updateDataModel(model, { path: "/x", value: value as A2UIValue })).toThrow();
    expect(model).toEqual({ x: 1 });
  }
});
