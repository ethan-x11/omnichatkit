import { expect, test } from "vitest";
import { decodeLiteralKeys, isA2UIIdentifier, validateDynamicValue } from "../../../../src/a2ui";

test("uses the vendored XID profile without normalizing names", () => {
  for (const valid of ["_", "_2", "𐐀", "Δέλτα", "a\u0301", "値2"]) expect(isA2UIIdentifier(valid)).toBe(true);
  for (const invalid of [null, 2, "2", "\u0301", "a-b", "a b", "a\u0000", "@call", "\u037a"]) {
    expect(isA2UIIdentifier(invalid)).toBe(false);
  }
});

test("decodes exactly one leading @ in literal keys through arrays and nested call arguments", () => {
  const input = Object.freeze({
    "@@": "hello", "@@@path": null, "x@@y": true, "@@call": "@@string",
    data: [{ "@@path": "/literal" }, { "@path": "/binding" }, { "@call": "run", args: { data: { "@@id": 1 } } }],
  });
  expect(decodeLiteralKeys(input)).toEqual({
    "@": "hello", "@@path": null, "x@@y": true, "@call": "@@string",
    data: [{ "@path": "/literal" }, { "@path": "/binding" }, { "@call": "run", args: { data: { "@id": 1 } } }],
  });
  expect(input.data[0]).toEqual({ "@@path": "/literal" });
  expect(validateDynamicValue(input)).toBe(true);
});

test("rejects collisions and keeps prototype-like data as own properties", () => {
  for (const bad of [{ "@path": "/a", "@@path": "/b" }, { "@call": "f", "@@call": "g" }, [{ "@bad": 1 }]]) {
    expect(() => decodeLiteralKeys(bad)).toThrow(TypeError);
  }
  const decoded = decodeLiteralKeys({ ["__proto__"]: { "@@safe": true } });
  expect(Object.getPrototypeOf(decoded)).toBe(Object.prototype);
  expect(Object.getOwnPropertyDescriptor(decoded, "__proto__")?.value).toEqual({ "@safe": true });
});
