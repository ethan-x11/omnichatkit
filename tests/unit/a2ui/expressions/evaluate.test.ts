import { expect, test, vi } from "vitest";
import {
  coerceDynamicBoolean, evaluateCheckRule, evaluateDynamic, SurfaceDataModel, type ExpressionContext,
} from "../../../../src/a2ui";

const binding = (path: string) => ({ "@path": path });
const check = { condition: { "@call": "check" }, message: "Check your ticket" };

function context(): ExpressionContext {
  return {
    model: new SurfaceDataModel({
      city: "Tokyo", active: true, missing: null, labels: ["A", "B"], mixed: ["A", 1],
      rows: [{ city: "Kyoto", price: 0 }, { city: "Osaka", price: 2.5, "a/b": "rail" }],
    }),
  };
}

test("D4 accepts only the specified truthy values", () => {
  for (const value of [true, " TRUE ", "true", "TrUe", 1, -0.01, { valid: true }]) {
    expect(coerceDynamicBoolean(value)).toBe(true);
  }
  for (const value of [false, "false", "0", "1", "yes", "hello", "", 0, -0, NaN, Infinity, -Infinity,
    undefined, null, [], [1], {}, { valid: false }, { valid: "true" }]) {
    expect(coerceDynamicBoolean(value)).toBe(false);
  }
});

test("resolves all four literal types and reads live values from the surface", async () => {
  const ctx = context();
  expect(await evaluateDynamic("string", "city", ctx)).toBe("city");
  expect(await evaluateDynamic("number", 0, ctx)).toBe(0);
  expect(await evaluateDynamic("boolean", false, ctx)).toBe(false);
  expect(await evaluateDynamic("stringList", ["a", "b"], ctx)).toEqual(["a", "b"]);
  expect(await evaluateDynamic("stringList", binding("/labels"), ctx)).toEqual(["A", "B"]);
  expect(await evaluateDynamic("stringList", binding("/mixed"), ctx)).toBeNull();
  expect(await evaluateDynamic("number", binding("/city"), ctx)).toBeNull();
  expect(await evaluateDynamic("string", binding("/active"), ctx)).toBe("true");
  expect(await evaluateDynamic("string", binding("/rows/0/price"), ctx)).toBe("0");
  expect(await evaluateDynamic("string", binding("/rows/0"), ctx)).toBe('{"city":"Kyoto","price":0}');
  expect(await evaluateDynamic("string", binding("/labels"), ctx)).toBe('["A","B"]');
  expect(await evaluateDynamic("string", binding("/unknown"), ctx)).toBeNull();
  expect(await evaluateDynamic("string", binding("/missing"), ctx)).toBeNull();
  expect(await evaluateDynamic("boolean", binding("/unknown"), ctx)).toBe(false);
  ctx.model.update({ path: "/city", value: "Osaka" });
  expect(await evaluateDynamic("string", binding("/city"), ctx)).toBe("Osaka");
});

test("ChildList scope applies only to relative paths and never leaks between items", async () => {
  const base = context();
  const a = { ...base, template: { path: "/rows", index: 0 } };
  const b = { ...base, template: { path: "/rows", index: 1 } };
  expect(await evaluateDynamic("string", binding("city"), a)).toBe("Kyoto");
  expect(await evaluateDynamic("string", binding("city"), b)).toBe("Osaka");
  expect(await evaluateDynamic("string", binding("/city"), b)).toBe("Tokyo");
  expect(await evaluateDynamic("number", binding("price"), b)).toBe(2.5);
  expect(await evaluateDynamic("string", binding("a~1b"), b)).toBe("rail");
  expect(await evaluateDynamic("string", binding(""), a)).toBe('{"city":"Kyoto","price":0}');
  await expect(evaluateDynamic("string", binding("__proto__/x"), a)).rejects.toThrow(/Unsafe/);
  await expect(evaluateDynamic("string", binding("city"), base)).rejects.toThrow(/template/);
  await expect(evaluateDynamic("number", binding("price"), {
    ...base, template: { path: "/rows", index: -1 },
  })).rejects.toThrow(/index/);
});

test("resolves nested expressions once and passes catalog, scope and decoded literals to async handlers", async () => {
  const call = vi.fn<NonNullable<ExpressionContext["call"]>>(request =>
    Promise.resolve(request.name === "lookup" ? ["Rail", "Ferry"] : { valid: true }));
  const ctx = { ...context(), call, template: { path: "/rows", index: 1 } };
  const expression = { "@call": "lookup", catalogId: "tickets", args: {
    city: binding("city"), opts: { "@@path": "/city", items: [binding("/active"), null, { "@call": "allowed" }] },
  } };
  expect(await evaluateDynamic("stringList", expression, ctx)).toEqual(["Rail", "Ferry"]);
  expect(call).toHaveBeenCalledTimes(2);
  expect(call.mock.calls[1]?.[0]).toMatchObject({
    name: "lookup", catalogId: "tickets", template: ctx.template,
    args: { city: "Osaka", opts: { "@path": "/city", items: [true, null, { valid: true }] } },
  });
  expect(expression.args.opts["@@path"]).toBe("/city");
  expect(await evaluateDynamic("boolean", { "@call": "allowed" }, ctx)).toBe(true);
});

test("invalid expressions never reach handlers", async () => {
  const call = vi.fn(() => true);
  for (const invalid of [{ "@call": "bad-name" }, { "@call": "run", args: { data: { "@oops": true } } }]) {
    await expect(evaluateDynamic("boolean", invalid, { ...context(), call })).rejects.toThrow(/expression/);
  }
  expect(call).not.toHaveBeenCalled();
  await expect(evaluateDynamic("boolean", check.condition, context())).rejects.toThrow(/handler/);
});

test("missing nested values become null, returned data stays literal and root list scopes are supported", async () => {
  const ctx = {
    model: new SurfaceDataModel({ "0": { city: "Kyoto" } }),
    template: { path: "/", index: 0 },
    call: vi.fn(() => ({ "@path": "/city" })),
  };
  const call = { "@call": "echo", args: { list: [binding("missing")], city: binding("city"), other: binding("/no") } };
  expect(await evaluateDynamic("string", call, ctx)).toBe('{"@path":"/city"}');
  expect(ctx.call).toHaveBeenCalledWith(expect.objectContaining({ args: { list: [null], city: "Kyoto", other: null } }));
  expect(await evaluateDynamic("number", check.condition, { ...ctx, call: () => Infinity })).toBeNull();
});

test("checks preserve results, fill missing details and apply D4 to bare conditions", async () => {
  const ctx = context();
  const rule = { condition: binding("/result") };
  const result = { valid: false, message: "Expired", code: "LATE", severity: "warning" };
  ctx.model.update({ path: "/result", value: result });
  expect(await evaluateCheckRule({ ...rule, message: "override" }, ctx)).toEqual(result);
  ctx.model.update({ path: "/result", value: { valid: true, code: "OK", severity: "info" } });
  expect(await evaluateCheckRule(rule, ctx)).toEqual({ valid: true, code: "OK", severity: "info" });
  expect(await evaluateCheckRule(check, { ...ctx, call: () => ({ valid: false }) })).toEqual({
    valid: false, message: check.message, severity: "error",
  });
  expect(await evaluateCheckRule(check, { ...ctx, call: () => true })).toEqual({ valid: true });
  expect(await evaluateCheckRule(check, { ...ctx, call: () => "false" })).toEqual({
    valid: false, message: check.message, severity: "error",
  });
  expect(await evaluateCheckRule({ condition: binding("/unknown") }, ctx)).toEqual({
    valid: false, message: "Validation failed", severity: "error",
  });
});

test("failed calls and agent response errors become invalid checks", async () => {
  const ctx = context();
  const remote = { version: "1.0", agentFunctionResponse: {
    functionCallId: "ticket1", error: { code: "FAILED", message: "Offline" },
  } };
  const expected = { valid: false, code: "EXPRESSION_ERROR", message: "Offline", severity: "error" };
  expect(await evaluateCheckRule(check, { ...ctx, call: () => remote })).toEqual(expected);
  await expect(evaluateDynamic("string", check.condition, { ...ctx, call: () => remote }))
    .rejects.toMatchObject({ functionCallId: "ticket1", message: "Offline" });
  expect(await evaluateCheckRule(check, { ...ctx, call: () => Promise.reject(new Error("Offline")) })).toEqual(expected);
  expect(await evaluateCheckRule(check, { ...ctx, call: () => ({
    version: "1.0", agentFunctionResponse: { functionCallId: "ticket1", value: true },
  }) })).toEqual({ valid: true });
  expect(await evaluateCheckRule({ condition: binding("/constructor") }, ctx)).toMatchObject({
    valid: false, code: "EXPRESSION_ERROR", severity: "error",
  });
  expect(await evaluateCheckRule({ condition: { "@call": "bad name" } }, ctx)).toMatchObject({
    valid: false, code: "EXPRESSION_ERROR", message: "Invalid check rule",
  });
  expect(await evaluateCheckRule(check, { ...ctx, call: vi.fn().mockRejectedValue(null) })).toMatchObject({
    valid: false, code: "EXPRESSION_ERROR", message: "Expression failed",
  });
});
