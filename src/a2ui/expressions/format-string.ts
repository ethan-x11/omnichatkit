import { pointerSegments, safeKey } from "../data-model/pointer";
import { isA2UIIdentifier, type DataBinding, type FunctionCall } from "../validation";

type Expression = string | number | boolean | null | DataBinding | FunctionCall;
export type FormatPart = string | { expression: Expression };

/** Parse without running calls. Plain text and quoted expressions remain distinguishable. */
export function parseFormatString(source: string): FormatPart[] {
  if (typeof source !== "string") throw new TypeError("Expected a format string");
  const parts: FormatPart[] = [];
  const token = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s(),:{}"'$]+/uy;
  let pos = 0;

  function fail(): never {
    throw new SyntaxError("Unexpected token");
  }

  function space() {
    while (/\s/u.test(source[pos] ?? "")) pos++;
  }

  function take(symbol: string) {
    space();
    if (!source.startsWith(symbol, pos)) return false;
    pos += symbol.length;
    return true;
  }

  function word() {
    space();
    token.lastIndex = pos;
    const match = token.exec(source);
    if (!match) return fail();
    pos = token.lastIndex;
    return match[0];
  }

  function expression(depth: number): Expression {
    if (depth > 32) return fail();
    if (take("${")) {
      const value = expression(depth + 1);
      if (!take("}")) return fail();
      return value;
    }
    const text = word();
    if (take("(")) {
      if (!isA2UIIdentifier(text) && text !== "@index") return fail();
      const args: NonNullable<FunctionCall["args"]> = {};
      if (!take(")")) {
        do {
          const name = word();
          if (!isA2UIIdentifier(name) || Object.hasOwn(args, name) || !take(":")) return fail();
          safeKey(name);
          args[name] = expression(depth + 1);
        } while (take(","));
        if (!take(")")) return fail();
      }
      return { "@call": text, args };
    }
    if (text.startsWith("'")) {
      // Normalize only the single-quote delimiters and their escapes for the JSON decoder.
      const inner = text.slice(1, -1).replace(/\\.|"/gu, s => s === "\\'" ? "'" : s === '"' ? '\\"' : s);
      return JSON.parse('"' + inner + '"') as string;
    }
    if (text.startsWith('"') || (!text.includes("/") && /^(?:true$|false$|null$|[0-9-])/u.test(text))) {
      const literal = JSON.parse(text) as string | number | boolean | null;
      if (typeof literal === "number" && !Number.isFinite(literal)) return fail();
      return literal;
    }
    if (!text.includes("/") && !/^[\p{XID_Start}_~][\p{XID_Continue}~.-]*$/u.test(text)) return fail();
    pointerSegments(text.startsWith("/") ? text : "/" + text, 32);
    return { "@path": text };
  }

  let plain = "";
  for (;;) {
    const start = source.indexOf("${", pos);
    if (start < 0) {
      plain += source.slice(pos);
      if (plain) parts.push(plain);
      return parts;
    }
    if (source[start - 1] === "\\") {
      plain += source.slice(pos, start - 1) + "${";
      pos = start + 2;
      continue;
    }
    plain += source.slice(pos, start);
    if (plain) parts.push(plain);
    plain = "";
    pos = start + 2;
    try {
      parts.push({ expression: expression(0) });
      if (!take("}")) fail();
    } catch (cause) {
      throw new SyntaxError("Invalid expression at " + String(pos), { cause });
    }
  }
}
