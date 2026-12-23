import { expect, test, vi } from "vitest";
import { evaluateBasicFunction, evaluateCheckRule, evaluateDynamic, SurfaceDataModel } from "../../../src/a2ui";

function setup() {
  const context = { model: new SurfaceDataModel({ url: "https://allowed.test/path" }), urlPolicy: vi.fn(() => true) };
  const navigation = { isActive: () => true, open: vi.fn(), sessionId: "preview", telemetry: { recordAudit: vi.fn() } };
  const navigate = (url: string) => evaluateBasicFunction({ "@call": "openUrl", args: { url } }, context, navigation);
  return { context, navigation, navigate };
}

test("only activated HTTP(S) actions may open, with policy, isolation and a redacted audit record", async () => {
  const { context, navigation, navigate } = setup();
  await evaluateBasicFunction({ "@call": "openUrl", args: { url: { "@path": "/url" } } }, context, navigation);
  expect(navigation.open).toHaveBeenCalledWith("https://allowed.test/path", "_blank", "noopener,noreferrer");
  expect(context.urlPolicy).toHaveBeenCalledWith("https://allowed.test/path", expect.objectContaining({ sessionId: "preview" }));
  expect(navigation.telemetry.recordAudit).toHaveBeenCalledWith(expect.objectContaining({
    sessionId: "preview", eventType: "openUrl",
  }));
  expect(navigation.telemetry.recordAudit.mock.calls[0]?.[0]).toHaveProperty("payloadHash", expect.stringMatching(/^[a-f0-9]{64}$/));
  expect(JSON.stringify(navigation.telemetry.recordAudit.mock.calls)).not.toContain("allowed");
  context.urlPolicy.mockReturnValue(false);
  await expect(navigate("https://blocked.test")).rejects.toThrow();
  navigation.isActive = () => false;
  await expect(navigate("http://allowed.test")).rejects.toThrow();
  expect(navigation.open).toHaveBeenCalledTimes(1);
});

test("scheme fuzzing, passive expressions and nested actions never trigger navigation", async () => {
  const { context, navigation, navigate } = setup();
  for (const scheme of ["javascript", "data", "file", "blob", "ftp", "vbscript", "content"]) {
    for (let i = 0; i <= scheme.length; i++) {
      for (const char of ["", "\t", "\n", "\r", "\0"]) {
        await expect(navigate(" " + scheme.slice(0, i).toUpperCase() + char + scheme.slice(i) + ":x")).rejects.toThrow();
      }
    }
  }
  for (const url of ["/local", "//host", "https://", "http://user:pass@host", "https:bad", "http://a\\b"]) {
    await expect(navigate(url)).rejects.toThrow();
  }
  const call = { "@call": "openUrl", args: { url: "https://example.org" } };
  await expect(evaluateDynamic("string", call, context)).rejects.toThrow();
  await expect(evaluateBasicFunction({ "@call": "required", args: { value: call } }, context, navigation)).rejects.toThrow();
  expect(context.urlPolicy).not.toHaveBeenCalled();
  expect(navigation.open).not.toHaveBeenCalled();
});

test("interpolation treats bound text as data across control characters and Unicode boundaries", async () => {
  const { context } = setup();
  const call = { "@call": "formatString", args: { value: "[${/label}]" } };
  const handler = vi.fn(() => "unexpected");
  for (const point of [...Array.from({ length: 128 }, (_, index) => index), 0x2028, 0x2029, 0xffff, 0x1f600, 0x10ffff]) {
    const label = String.fromCodePoint(point) + "${unexpected()}";
    context.model.update({ path: "/label", value: label });
    expect(await evaluateBasicFunction(call, { ...context, call: handler })).toBe("[" + label + "]");
    expect(await evaluateBasicFunction({ "@call": "length", args: { value: label, max: 16, min: 16 } }, context))
      .toEqual({ valid: true });
  }
  expect(handler).not.toHaveBeenCalled();
});

test("regex preflight and recursive format references fail as expression errors", async () => {
  const { context } = setup();
  for (const pattern of ["(a+)+$", "(a|aa)+", "\\d+\\d+", ".", "x".repeat(257)]) {
    const condition = { "@call": "regex", args: { value: "a".repeat(pattern === "." ? 4097 : 128), pattern } };
    expect(await evaluateCheckRule({ condition }, context)).toMatchObject({ valid: false, code: "EXPRESSION_ERROR" });
  }
  context.model.update({ path: "/loop", value: "${formatString(value:/loop)}" });
  const condition = { "@call": "formatString", args: { value: { "@path": "/loop" } } };
  expect(await evaluateCheckRule({ condition }, context)).toMatchObject({ valid: false, code: "EXPRESSION_ERROR" });
});
