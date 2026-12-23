import { expect, test } from "vitest";
import { sanitizeMediaUrl, validateSafePortableRegex } from "../../../src/a2ui";

const patterns = [
  "(a+)+$", "(a*){2,}", "(a+){2}", "((a+)?b)*", "(a|ab)*", "(a|aa)+", "(a?b|b)+",
  "(?:[a-f]|[d-z]){1,}", "(x(a|ab)y)+", "(a?)+", "(a{1,3})+", "a+a*a+", ".*.*",
  "(a+)(?:a+)", "a+(b|)a+", "a+aa+", "(ab)+(bc)+", "[^x]+[a-x]+", "(😀|😀x)+",
  "\\d+\\s*\\d+", "\\d+(?:\\s*)\\d+", "(\\w|\\d)+", "a+\\x61+", "\\u{1F600}+😀+", "\\s+\\t+",
];

test("rejects ambiguous repetitions before compilation in under 1 ms per pattern", () => {
  const input = "a".repeat(4095) + "!";
  for (const pattern of patterns) {
    expect(() => { validateSafePortableRegex(pattern, input); }, pattern).toThrow(expect.objectContaining({ code: "EXPRESSION_ERROR" }));
    const samples = Array.from({ length: 5 }, () => {
      const start = performance.now();
      for (let i = 0; i < 20; i++) {
        try { validateSafePortableRegex(pattern, input); }
        catch (error) { if (!(error instanceof SyntaxError)) throw error; }
      }
      return (performance.now() - start) / 20;
    });
    expect(samples.sort((a, b) => a - b)[2], pattern).toBeLessThan(1);
  }
});

test("non-portable syntax and oversize inputs fail before evaluation", () => {
  for (const pattern of [
    "(a)\\1", "\\9", "\\k<name>", "(?=x)", "(?!x)", "(?<=x)", "(?<!x)", "(?<name>x)",
    "(?i:x)", "(?i)", "\\p{L}", "\\P{N}", "(".repeat(100_000),
  ]) {
    expect(() => { validateSafePortableRegex(pattern, ""); }, pattern.slice(0, 20)).toThrow(SyntaxError);
  }
  expect(() => { validateSafePortableRegex(".", "a".repeat(100_000)); }).toThrow(SyntaxError);
});

test("scheme checks survive mixed case, boundary controls and embedded URL whitespace", () => {
  for (const scheme of ["javascript", "file", "content", "blob", "ftp", "vbscript"]) {
    for (let i = 0; i < scheme.length; i++) {
      const mixed = scheme.slice(0, i).toUpperCase() + scheme.slice(i);
      for (const separator of ["", "\t", "\r", "\n"]) {
        const prefix = mixed.slice(0, i) + separator + mixed.slice(i);
        for (let control = 0; control <= 32; control++) {
          expect(sanitizeMediaUrl(String.fromCharCode(control) + prefix + ":x\x7f")).toBeNull();
        }
      }
    }
  }
});

test("invalid schemes and disguised SVG data cannot reach media elements", () => {
  for (const url of [
    null, {}, "", " \x00\r", "javascript:alert(1)", "\x00 \tJaVaScript:x", "java\nscript:x",
    "file:/x", "content:x", "blob:https://host/id", "ftp://host", "vbscript:x", "custom:value",
    "//other.host", "/\\other.host", "data:text/html,x", "data:image/,", "data:image/png",
    "data:image/svg+xml,x", "DATA:IMAGE/SVG+XML;base64,abc", "data:image/svg+xml ;base64,x",
    "data:image/sv\ng+xml,x", "data:audio/mpeg,", "data:image/png;foo\nbar,x",
  ]) {
    expect(sanitizeMediaUrl(url)).toBeNull();
  }
});
