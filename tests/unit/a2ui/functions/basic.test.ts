import { afterEach, expect, test, vi } from "vitest";
import {
  evaluateBasicFunction, evaluateCheckRule, evaluateDynamic, SurfaceDataModel,
  type A2UIValue, type ExpressionContext,
} from "../../../../src/a2ui";

afterEach(() => { vi.unstubAllEnvs(); });

function context(): ExpressionContext {
  return {
    model: new SurfaceDataModel({ rows: [{ city: "Kyoto", fare: 1250 }], ok: " TRUE ", active: false }),
    locale: "en-US", timeZone: "UTC", template: { path: "/rows", index: 0 },
  };
}

function run(name: string, args: Record<string, A2UIValue>, ctx = context()) {
  return evaluateBasicFunction({ "@call": name, args }, ctx);
}

test("index and interpolation resolve bindings and nested local and remote expressions once", async () => {
  const ctx = context();
  expect(await evaluateBasicFunction({ "@call": "@index" }, ctx)).toBe(0);
  expect(await run("@index", { offset: 1 }, ctx)).toBe(1);
  const value = "${@index(offset:1)}. ${city}: ${formatCurrency(value:fare, currency:'USD')} \\ ${false}";
  expect(await evaluateDynamic("string", { "@call": "formatString", args: { value } }, ctx))
    .toBe("1. Kyoto: $1,250.00 \\ false");
  expect(await run("formatString", { value: "\\${city} ${/missing} ${null} ${/rows}" }))
    .toBe('${city}   [{"city":"Kyoto","fare":1250}]');
  ctx.call = vi.fn(() => "${city}");
  expect(await run("formatString", { value: "${lookup()}" }, ctx)).toBe("${city}");
  expect(await evaluateDynamic("string", { "@call": "email", catalogId: "custom" }, ctx)).toBe("${city}");
  expect(ctx.call).toHaveBeenCalledTimes(2);
  await expect(run("@index", {}, { model: ctx.model })).rejects.toThrow();
  await expect(run("@index", {}, { ...ctx, template: { path: "/", index: -1 } })).rejects.toThrow();
  await expect(run("unknown", {}, ctx)).rejects.toThrow();
  await expect(run("bad name", {})).rejects.toThrow();
});

test("required, length, numeric, email and regex return validation results", async () => {
  for (const value of [null, "", " \n", [], { "@path": "/missing" }]) {
    expect(await run("required", { value })).toEqual({ valid: false });
  }
  for (const value of [0, false, {}, [null], "a"]) expect(await run("required", { value })).toEqual({ valid: true });
  for (const [name, args, valid] of [
    ["length", { value: "A😀", min: 2, max: 2 }, true],
    ["length", { value: [1, 2], max: 1 }, false],
    ["length", { value: null, min: 0 }, false],
    ["numeric", { value: -1.5, min: -1.5, max: 0 }, true],
    ["numeric", { value: 2, max: 1 }, false],
    ["numeric", { value: "1", min: 1 }, false],
    ["email", { value: "first.last+tag@rail.example.org" }, true],
    ["regex", { value: "😀123", pattern: "^.\\d+$" }, true],
    ["regex", { value: "Hello", pattern: "hello" }, false],
    ["regex", { value: null, pattern: "x" }, false],
  ] as const) expect(await run(name, { ...args } as Record<string, A2UIValue>)).toEqual({ valid });
  for (const value of ["a..b@c.io", ".a@b.co", "a.@b.co", "@", "a@b", "a@-b.io", "a@b-.io", "a@a..com", "a b@c.io", null]) {
    expect(await run("email", { value })).toEqual({ valid: false });
  }
  expect(await evaluateCheckRule({ condition: { "@call": "email", args: { value: "bad" } }, message: "Fix email" }, context()))
    .toEqual({ valid: false, severity: "error", message: "Fix email" });
});

test("logical calls use D4, including result.valid, and skip unused expressions", async () => {
  const ctx = context();
  ctx.call = vi.fn(() => { throw new Error("unreachable"); });
  const skip = { "@call": "skip" };
  const truth = { "@path": "/ok" };
  const falsity = { "@call": "required", args: { value: "" } };
  expect(await run("and", { values: [truth, falsity, skip] }, ctx)).toBe(false);
  expect(await run("or", { values: [falsity, truth, skip] }, ctx)).toBe(true);
  expect(await run("and", { values: [1, true] })).toBe(true);
  expect(await run("or", { values: [0, "false"] })).toBe(false);
  expect(await run("not", { value: falsity })).toBe(true);
  expect(ctx.call).not.toHaveBeenCalled();
  await expect(run("or", { values: [] })).rejects.toThrow();
});

test("locale, fixed precision, currency defaults and explicit plural forms", async () => {
  expect(await run("formatNumber", { value: 1234.5, decimals: 3 })).toBe("1,234.500");
  expect(await run("formatCurrency", { value: 1234, currency: "USD", grouping: false })).toBe("$1234.00");
  expect(await run("formatCurrency", { value: 1234, currency: "JPY", decimals: 1 })).toBe("¥1,234.0");
  const ctx = { ...context(), locale: "de-DE" };
  expect(await run("formatNumber", { value: 1234.5 }, ctx)).toBe("1.234,5");
  const forms = { zero: "none", one: "single", two: "pair", few: "few", many: "many", other: "other" };
  for (const [value, form] of [[0, "none"], [1, "single"], [2, "pair"], [3, "few"], [5, "many"], [1.2, "other"]] as const) {
    expect(await run("pluralize", { value, ...forms }, { ...ctx, locale: "ru" })).toBe(form);
  }
  expect(await run("pluralize", { count: 1, other: "fallback" })).toBe("fallback");
  for (const args of [{ value: "2" }, { value: 2, decimals: -1 }, { value: 2, decimals: 1.5 }]) {
    await expect(run("formatNumber", args)).rejects.toThrow();
  }
  await expect(run("formatCurrency", { value: 2, currency: "US" })).rejects.toThrow();
  await expect(run("pluralize", { value: 2 })).rejects.toThrow();
});

test("catalog TR35 tokens, escaped literals, zone rollover, midnight and noon", async () => {
  const value = "2026-01-06T03:04:05Z";
  expect(await run("formatDate", { value, format: "yy yyyy M MM MMM MMMM d dd E EEEE h hh H HH mm ss a" }))
    .toBe("26 2026 1 01 Jan January 6 06 Tue Tuesday 3 03 3 03 04 05 AM");
  expect(await run("formatDate", { value: 0, format: "yyyy-MM-dd'T'HH:mm:ss 'o''clock' h a" }))
    .toBe("1970-01-01T00:00:00 o'clock 12 AM");
  expect(await run("formatDate", { value: 43200000, format: "hh:mm a" })).toBe("12:00 PM");
  expect(await run("formatDate", { value, format: "yyyy-MM-dd HH:mm" }, { ...context(), timeZone: "America/New_York" }))
    .toBe("2026-01-05 22:04");
  for (const format of ["zz", "'", "yyy", "hh:mm"]) await expect(run("formatDate", { value, format })).rejects.toThrow();
  await expect(run("formatDate", { value: "bad", format: "E" })).rejects.toThrow();
  await expect(run("formatDate", { value: false, format: "E" })).rejects.toThrow();
  expect(await run("formatDate", { value, format: "E '' E" })).toBe("Tue ' Tue");
});

test.each([
  ["Asia/Kolkata", -330, "2025-07-16 00:30"],
  ["America/New_York", 240, "2025-07-15 15:00"],
  ["UTC", 0, "2025-07-15 19:00"],
])("dates read as written on a device in %s, and only numbers are local", async (zone, offset, local) => {
  vi.stubEnv("TZ", zone);
  // Without this, a runtime that ignores the stub would pass every case below in its own zone.
  expect(new Date("2025-07-15T00:00:00Z").getTimezoneOffset()).toBe(offset);
  const device = context();
  delete device.timeZone;
  const read = (value: A2UIValue, ctx = device) => run("formatDate", { value, format: "yyyy-MM-dd HH:mm" }, ctx);
  for (const suffix of ["Z", "+05:30", "+0530", "-08", "", ":00Z", ":00.123456+00:00"]) {
    expect(await read("2025-07-15T19:00" + suffix), suffix).toBe("2025-07-15 19:00");
  }
  expect(await read("2025-07-15 19:00:00+00:00")).toBe("2025-07-15 19:00");
  expect(await read("2025-12-15")).toBe("2025-12-15 00:00");
  // New York skips this time when daylight saving starts.
  expect(await read("2026-03-08T02:30:00")).toBe("2026-03-08 02:30");
  expect(await read("July 15, 2025 19:00")).toBe("2025-07-15 19:00");
  const moment = Date.UTC(2025, 6, 15, 19);
  expect(await read(moment)).toBe(local);

  const tokyo = { ...device, timeZone: "Asia/Tokyo" };
  for (const value of ["2025-07-15T19:00:00Z", moment]) expect(await read(value, tokyo)).toBe("2025-07-16 04:00");
  expect(await read("2025-07-15T19:00:00", tokyo)).toBe("2025-07-15 19:00");
  expect(await read("2025-12-15", tokyo)).toBe("2025-12-15 00:00");
  for (const value of ["", "2026-13-01", "2025-07-15T25:00:00Z"]) await expect(read(value)).rejects.toThrow();
});

test("openUrl uses a live activation check, a canonical policy URL and optional telemetry", async () => {
  const ctx = context();
  const recordAudit = vi.fn();
  const open = vi.fn();
  const host = { isActive: () => true, open, sessionId: "demo" };
  const action = (url: string) => ({ "@call": "openUrl", args: { url } });
  await evaluateBasicFunction(action("  HTTP://Example.org  "), ctx, host);
  expect(open).toHaveBeenCalledWith("http://example.org/", "_blank", "noopener,noreferrer");
  ctx.urlPolicy = url => url === "https://example.org/path";
  const call = action("https://example.org/a/../path");
  await evaluateBasicFunction(call, ctx, { ...host, telemetry: { recordAudit } });
  expect(recordAudit).toHaveBeenCalledOnce();
  await expect(evaluateBasicFunction(call, ctx, { ...host, isActive: () => false })).rejects.toThrow();
  await expect(evaluateBasicFunction(call, ctx)).rejects.toThrow();
  for (const url of ["https://x.org", "https://a:b@example.org", "https://:b@example.org", "data:,x", "http://x y"]) {
    await expect(evaluateBasicFunction(action(url), ctx, host)).rejects.toThrow();
  }
  expect(open).toHaveBeenCalledTimes(2);
});

test("limits recursive calls through a model-backed format template", async () => {
  const ctx = context();
  ctx.model.update({ path: "/loop", value: "${formatString(value:/loop)}" });
  await expect(run("formatString", { value: { "@path": "/loop" } }, ctx)).rejects.toThrow(/nesting/);
});
