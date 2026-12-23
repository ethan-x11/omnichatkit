/** The TR35 field inventory declared by the v1.0 Basic Catalog. */
export function formatDate(value: unknown, pattern: string, locale?: string, timeZone?: string): string {
  if (typeof value !== "number" && typeof value !== "string") throw new TypeError("Expected timestamp");
  const date = new Date(value);
  const fields = new Map<string, string>();
  function parts(options: Intl.DateTimeFormatOptions) {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone, calendar: "gregory" }).formatToParts(date);
  }

  for (const { type, value: text } of parts({
    year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit",
    hourCycle: "h23", numberingSystem: "latn",
  })) fields.set(type, text);
  const tokens: Record<string, string> = {
    yy: "year", yyyy: "year", M: "month", MM: "month", d: "day", dd: "day",
    h: "hour", hh: "hour", H: "hour", HH: "hour", mm: "minute", ss: "second",
  };
  const used = new Set<string>();
  const output = pattern.replace(/'(?:[^']|'')*'|([A-Za-z])\1*|'/gu, token => {
    if (token === "'") throw new SyntaxError("Unclosed date literal");
    if (token.startsWith("'")) return token === "''" ? "'" : token.slice(1, -1).replaceAll("''", "'");
    used.add(token);
    const field = tokens[token];
    if (field) {
      let n = Number(fields.get(field));
      if (token.startsWith("h")) n = n % 12 || 12;
      return String(n).padStart(token.length, "0").slice(token === "yy" ? -2 : 0);
    }
    if (!["a", "MMM", "MMMM", "E", "EEEE"].includes(token)) throw new SyntaxError("Unsupported date field");
    const key = token === "a" ? "dayPeriod" : token.startsWith("E") ? "weekday" : "month";
    const cached = fields.get(token);
    if (cached !== undefined) return cached;
    const options: Intl.DateTimeFormatOptions = token === "a" ? { hour: "numeric", hour12: true }
      : { [key]: token.length === 4 ? "long" : "short" };
    const text = parts(options).filter(part => part.type === key).map(part => part.value).join("");
    fields.set(token, text);
    return text;
  });
  if ((used.has("h") || used.has("hh")) && !used.has("a")) throw new SyntaxError("12-hour time requires a period");
  return output;
}
