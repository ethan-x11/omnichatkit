import { expect, test } from "vitest";
import { parseFormatString } from "../../../src/a2ui";

test("interpolation only produces data and rejects executable syntax and unsafe path segments", () => {
  expect(parseFormatString("${openUrl(url:'https://example.org/')}")).toEqual([
    { expression: { "@call": "openUrl", args: { url: "https://example.org/" } } },
  ]);
  for (const key of ["__proto__", "constructor", "prototype"]) {
    for (const value of ["${fn(" + key + ": true)}", "${/a/" + key + "}", "${fn(x: item/" + key + ")}"]) {
      expect(() => parseFormatString(value)).toThrow(SyntaxError);
    }
  }
  for (const value of ["${globalThis.alert(1)}", "${f()()}", "${x = 3}", "${() => 1}"]) {
    expect(() => parseFormatString(value)).toThrow(SyntaxError);
  }
});

test("quoted escapes and nested interpolation cannot exhaust the parser stack", () => {
  expect(() => parseFormatString("${".repeat(50_000) + "x")).toThrow(SyntaxError);
  expect(() => parseFormatString("${'" + "\\'".repeat(50_000))).toThrow(SyntaxError);
  expect(parseFormatString("${0/name}")).toEqual([{ expression: { "@path": "0/name" } }]);
});
