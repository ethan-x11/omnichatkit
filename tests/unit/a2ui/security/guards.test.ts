import { expect, test } from "vitest";
import { sanitizeMediaUrl, validateSafePortableRegex } from "../../../../src/a2ui";

test("portable groups, character ranges and disjoint repetitions pass preflight", () => {
  for (const pattern of [
    "", "^$", "^(?:cat|dog)+$", "(a+)?", "(ab){0,1}", "x{0}y{100}z{1,100}?", "q{100,}",
    "a+b+", "a+[-]a+", "[^a]+a+", "[a-zA-Z0-9_-]+", "(a|b)+", "(😀|🙃)*", "[😀-🙏]+", "[^\\u{10ffff}]",
    "\\d+-\\d+", "\\w+\\W+", "\\S+\\s+", ".+\\n+", "\\bword\\B", "[\\b\\-\\]]",
    "\\(\\+\\)\\.\\/\\\\", "\\t\\r\\f\\v\\0", "\\x41\\u0061\\u{1F600}", "[^\\d\\w]+\\d+", "(a{2}|b){3}",
  ]) {
    expect(() => { validateSafePortableRegex(pattern, ""); }, pattern).not.toThrow();
  }
});

test("limits count code points, including astral characters", () => {
  const value = "😀".repeat(4096);
  expect(() => { validateSafePortableRegex("😀".repeat(256), value); }).not.toThrow();
  for (const [pattern, input] of [["😀".repeat(257), ""], [".", value + "x"], ["x".repeat(257), ""], ["", "a".repeat(4097)]] as const) {
    expect(() => { validateSafePortableRegex(pattern, input); }).toThrow(expect.objectContaining({ code: "EXPRESSION_ERROR" }));
  }
});

test("malformed patterns and unrecognized escapes fail closed", () => {
  for (const pattern of [
    "(", ")", "[", "[z-a]", "[a-\\d]", "[\\w-a]", "a**", "*a", "a{", "a{,}", "a{2,1}",
    "a{101}", "a{101,}", "a{1,101}", "a{1x}", "a{1,3", "a}", "]", "^+", "\\", "\\q", "\\01",
    "\\u{}", "\\u{110000}", "\\u{12", "\\xg1", "\\uD800", "\\-", "[\\B]", "(?=x)", "(a+)+", "\\d+\\d+",
  ]) {
    expect(() => { validateSafePortableRegex(pattern, ""); }, pattern).toThrow(SyntaxError);
  }
});

test("media URLs are trimmed and restricted to relative paths, web and media data", () => {
  for (const invalid of [undefined, "  ", "//example.org", "data:image/png,", "file:/photo.jpg"]) {
    expect(sanitizeMediaUrl(invalid)).toBeNull();
  }
  for (const url of [
    "Http://example.org/image", "https://example.org", "../a.jpg", "/assets/a:b", "photo.png?url=a:b",
    "#poster", "data:image/png;base64,QUJD", "DATA:Audio/ogg,abc", "data:video/mp4;base64,abc",
  ]) {
    expect(sanitizeMediaUrl("\x00 \u2002" + url + "\x7f\n")).toBe(url);
  }
  const svg = "data:IMAGE/SVG+XML;charset=utf-8,abc";
  expect(sanitizeMediaUrl(svg)).toBeNull();
  expect(sanitizeMediaUrl(svg, { allowSvg: true })).toBe(svg);
  const large = "data:image/jpeg;base64," + "A".repeat(4_000_000);
  expect(sanitizeMediaUrl(large)).toBe(large);
});
