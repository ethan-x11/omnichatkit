type Range = [number, number];
type Node =
  | { kind: "atom"; ranges: Range[] }
  | { kind: "sequence" | "choice"; children: Node[] }
  | { kind: "repeat"; body: Node; min: number; max: number };

function reject(): never {
  throw Object.assign(new SyntaxError("Invalid or unsafe A2UI regex"), { code: "EXPRESSION_ERROR" });
}

const classes: Record<string, Range[]> = {
  d: [[48, 57]],
  w: [[48, 57], [65, 90], [95, 95], [97, 122]],
  s: [[9, 13], [32, 32], [160, 160], [5760, 5760], [8192, 8202], [8232, 8233],
    [8239, 8239], [8287, 8287], [12288, 12288], [65279, 65279]],
};
const controls: Record<string, number> = { b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, "0": 0 };

function complement(ranges: Range[]): Range[] {
  const result: Range[] = [];
  let next = 0;
  for (const [lo, hi] of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (lo > next) result.push([next, lo - 1]);
    next = Math.max(next, hi + 1);
  }
  if (next <= 0x10ffff) result.push([next, 0x10ffff]);
  return result;
}

const dot = complement([[10, 10], [13, 13], [8232, 8233]]);

function parse(chars: string[]): Node {
  let index = 0;
  const peek = () => chars[index] ?? "";
  const take = () => chars[index++] ?? reject();
  function eat(char: string) {
    if (peek() !== char) return false;
    index++;
    return true;
  }

  function character(inClass: boolean): number | Range[] {
    if (!eat("\\")) return take().codePointAt(0) ?? reject();
    const escape = take();
    const ranges = classes[escape.toLowerCase()];
    if (ranges) return escape === escape.toLowerCase() ? ranges : complement(ranges);
    if (escape === "0" && /\d/.test(peek())) reject();
    const control = controls[escape];
    if (control !== undefined) return control;
    if ("^$\\.*+?()[]{}|/".includes(escape) || (inClass && escape === "-")) return escape.charCodeAt(0);
    if (escape !== "x" && escape !== "u") reject();
    const braced = escape === "u" && eat("{");
    const length = braced ? Infinity : escape === "u" ? 4 : 2;
    let hex = "";
    while (hex.length < length && /[a-fA-F0-9]/.test(peek())) hex += take();
    if (!hex || (braced ? !eat("}") : hex.length !== length)) reject();
    const point = parseInt(hex, 16);
    // Do not approximate pairs of surrogate escapes as independent atoms.
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) reject();
    return point;
  }

  function atom(): Node {
    if (eat("(")) {
      if (eat("?") && !eat(":")) reject();
      const group = expression();
      if (!eat(")")) reject();
      return group;
    }
    if (eat(".")) return { kind: "atom", ranges: dot };
    const bracket = eat("[");
    const negative = bracket && eat("^");
    const ranges: Range[] = [];
    if (!bracket && "*+?{}]".includes(peek())) reject();
    while (!bracket || !eat("]")) {
      const start = character(bracket);
      if (bracket && peek() === "-" && chars[index + 1] !== "]") {
        index++;
        const end = character(true);
        if (typeof start !== "number" || typeof end !== "number" || end < start) reject();
        ranges.push([start, end]);
      } else if (typeof start === "number") ranges.push([start, start]);
      else ranges.push(...start);
      if (!bracket) break;
    }
    return { kind: "atom", ranges: negative ? complement(ranges) : ranges };
  }

  function count() {
    if (!/\d/.test(peek())) reject();
    let n = 0;
    while (/\d/.test(peek())) n = n * 10 + Number(take());
    if (n > 100) reject();
    return n;
  }

  function term(): Node {
    if (eat("^") || eat("$")) return { kind: "sequence", children: [] };
    if (peek() === "\\" && /^[bB]$/.test(chars[index + 1] ?? "")) {
      index += 2;
      return { kind: "sequence", children: [] };
    }
    const body = atom();
    let min = 0;
    let max = Infinity;
    if (eat("{")) {
      min = count();
      max = !eat(",") ? min : peek() === "}" ? Infinity : count();
      if (!eat("}") || min > max) reject();
    } else if (eat("+")) min = 1;
    else if (eat("?")) max = 1;
    else if (!eat("*")) return body;
    eat("?"); // Lazy quantifiers have the same bounds.
    return { kind: "repeat", body, min, max };
  }

  function expression(): Node {
    const branches: Node[] = [];
    do {
      const children: Node[] = [];
      while (peek() && !")|".includes(peek())) children.push(term());
      branches.push({ kind: "sequence", children });
    } while (eat("|"));
    return { kind: "choice", children: branches };
  }

  const root = expression();
  if (peek()) reject();
  return root;
}

function overlaps(left: Range[], right: Range[]) {
  return left.some(([a, b]) => right.some(([c, d]) => a <= d && c <= b));
}

interface Analysis {
  first: Range[];
  last: Range[];
  nullable: boolean;
  ambiguous: boolean;
  pending: Range[];
}

// Pending ranges are the tails of earlier unbounded repeats that have not
// crossed a mandatory disjoint separator on every path through the tree.
function analyze(node: Node, incoming: Range[]): Analysis {
  if (node.kind === "atom") {
    const { ranges } = node;
    const pending = incoming.filter(range => overlaps([range], ranges));
    return { first: ranges, last: ranges, nullable: false, ambiguous: false, pending };
  }
  if (node.kind === "repeat") {
    const result = analyze(node.body, incoming);
    if (node.max > 1 && (result.ambiguous || result.nullable)) reject();
    if (node.max === Infinity) {
      if (overlaps(incoming, result.first)) reject();
      result.pending = result.last;
    }
    if (!node.min) {
      result.nullable = true;
      result.pending = [...new Set([...incoming, ...result.pending])];
    }
    result.ambiguous ||= node.min !== node.max;
    return result;
  }

  const choice = node.kind === "choice";
  const first: Range[] = [];
  let last: Range[] = [];
  let nullable = !choice;
  let ambiguous = false;
  let pending = choice ? [] : incoming;
  for (const child of node.children) {
    const part = analyze(child, choice ? incoming : pending);
    ambiguous ||= part.ambiguous || (choice && overlaps(first, part.first));
    if (choice || nullable) first.push(...part.first);
    last = choice || part.nullable ? [...last, ...part.last] : part.last;
    nullable = choice ? nullable || part.nullable : nullable && part.nullable;
    pending = choice ? [...new Set([...pending, ...part.pending])] : part.pending;
  }
  return { first, last, nullable, ambiguous, pending };
}

/** Static preflight for the portable Unicode dialect. Never compiles or executes the pattern. */
export function validateSafePortableRegex(pattern: string, input: string): void {
  if (typeof pattern !== "string" || typeof input !== "string" || pattern.length > 512 || input.length > 8192) reject();
  const chars = Array.from(pattern);
  if (chars.length > 256 || Array.from(input).length > 4096) reject();
  analyze(parse(chars), []);
}
