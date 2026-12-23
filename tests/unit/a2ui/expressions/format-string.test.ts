import { expect, test } from "vitest";
import { evaluateDynamic, parseFormatString, SurfaceDataModel } from "../../../../src/a2ui";

test("keeps text, escaped openings, adjacent expressions and pointer escapes distinct", () => {
  expect(parseFormatString("")).toEqual([]);
  expect(parseFormatString("Only $ and }")).toEqual(["Only $ and }"]);
  expect(parseFormatString("Cost \\${currency} · ${ /user/a~1b }${item/price}!")).toEqual([
    "Cost ${currency} · ", { expression: { "@path": "/user/a~1b" } }, { expression: { "@path": "item/price" } }, "!",
  ]);
  expect(parseFormatString("\\${a}\\${b}")).toEqual(["${a}${b}"]);
  expect(parseFormatString("${name}${/}")).toEqual([{ expression: { "@path": "name" } }, { expression: { "@path": "/" } }]);
});

test("handles quoted delimiters and escapes without interpreting quoted interpolations", () => {
  expect(parseFormatString("${'it\\'s \"a,b\" }'} ${\"\\\"hi\\\"\\n\\u96ea ${x}\"}")).toEqual([
    { expression: "it's \"a,b\" }" }, " ", { expression: "\"hi\"\n雪 ${x}" },
  ]);
  expect(parseFormatString("${'a\\\\b'}${''}")).toEqual([{ expression: "a\\b" }, { expression: "" }]);
});

test("parses finite JSON numbers, keywords and named arguments without relying on truthiness", () => {
  expect(parseFormatString("${fn( amount: -2.75e+2, count: 0, yes: true, no:false, empty:null )}")).toEqual([
    { expression: { "@call": "fn", args: { amount: -275, count: 0, yes: true, no: false, empty: null } } },
  ]);
  expect(parseFormatString("${true}${false}${null}${0}")).toEqual([
    { expression: true }, { expression: false }, { expression: null }, { expression: 0 },
  ]);
});

test("catalog examples, Unicode identifiers and nested calls produce evaluator inputs", async () => {
  expect(parseFormatString("${formatDate(value:${/currentDate}, format:'MM-dd')}")).toEqual([
    { expression: { "@call": "formatDate", args: { value: { "@path": "/currentDate" }, format: "MM-dd" } } },
  ]);
  const [part] = parseFormatString("${合計(価格: item/price, fee: tax(rate: rate()), pos: @index())}");
  if (!part || typeof part === "string" || !part.expression || typeof part.expression !== "object") {
    throw new Error("Expected a parsed call");
  }
  const result = await evaluateDynamic("number", part.expression, {
    model: new SurfaceDataModel({ rows: [{ item: { price: 45 } }] }),
    template: { path: "/rows", index: 0 },
    call({ name, args, template }) {
      if (name === "rate") return 2;
      if (name === "@index") return template?.index;
      if (name === "tax") return args.rate;
      return Number(args.価格) + Number(args.fee) + Number(args.pos);
    },
  });
  expect(result).toBe(47);
});

test("rejects malformed, unsafe and executable syntax with a source position", () => {
  for (const bad of [
    "${", "${}", "${  }", "${1", "${a b}", "${foo(}", "${foo(x)}", "${fn(1:2)}", "${fn(x:)}",
    "${f(a:1,)}", "${f(a:0,a:1)}", "${f(a:1 b:2)}", "${f(a:${/x)}", "${f(/x)}", "${bad-name()}",
    "${unknown.foo()}", "${1 + 2}", "${0x10}", "${1e999}", "${01}", "${[1]}", "${'bad\\q'}",
    "${'unclosed}", "${a;alert()}", "${x~2}", "${/__proto__/x}", "${fn(constructor: 0)}",
  ]) {
    expect(() => parseFormatString(bad), bad).toThrow(/at \d+/);
  }
  expect(() => parseFormatString(12 as never)).toThrow(TypeError);
});

test("bounds recursive calls and handles long unterminated strings", () => {
  const nested = (count: number) => "${" + "f(x:".repeat(count) + "0" + ")".repeat(count) + "}";
  expect(parseFormatString(nested(32))).toHaveLength(1);
  expect(() => parseFormatString(nested(10_000))).toThrow(SyntaxError);
  expect(() => parseFormatString("${\"" + "a".repeat(50_000))).toThrow(SyntaxError);
});
