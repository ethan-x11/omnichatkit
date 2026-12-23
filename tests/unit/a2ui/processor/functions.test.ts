import { expect, test, vi } from "vitest";
import { A2UIMessageProcessor, type ProcessorOptions, type A2UIRendererToAgentMessage, type RendererFunction } from "../../../../src/a2ui";

const surfaceId = "trip";
const create = { version: "1.0", createSurface: { surfaceId, dataModel: { city: "Kyoto" } } };
const remove = { version: "1.0", deleteSurface: { surfaceId } };
const lookup = { "@call": "lookup" };
const renderer = (name: string, scoped = false) => ({
  version: "1.0", callRendererFunction: {
    functionCallId: "test", ...(scoped && { surfaceId }),
    callFunction: { "@call": name, catalogId: "local", args: { city: { "@path": "/city" } } },
  },
});

function setup(options: ProcessorOptions = {}) {
  const messages: A2UIRendererToAgentMessage[] = [];
  const processor = new A2UIMessageProcessor({ onMessage: message => { messages.push(message); }, ...options });
  processor.process(create);
  return { processor, messages };
}

test("local functions and system functions take precedence, including nested format calls", async () => {
  const { processor, messages } = setup({
    resolveFunction: (_, name) => name === "label" ? { execute: args => args.city } : undefined,
  });
  const format = { "@call": "formatString", args: { value: "${label(city:/city)}" } };
  expect(await processor.bind(surfaceId, "string", format)).toBe("Kyoto");
  expect(await processor.bind(surfaceId, "number", { "@call": "@index" }, { template: { path: "/", index: 3 } })).toBe(3);
  expect(await processor.check(surfaceId, { condition: { "@call": "required", args: { value: "x" } } })).toEqual({ valid: true });
  expect(await processor.check(surfaceId, { condition: { "@call": "bad name" } })).toMatchObject({ valid: false });
  await expect(processor.bind("absent", "string", format)).rejects.toThrow("Unknown surface");
  await expect(processor.runAction(surfaceId, { "@call": "bad name" })).rejects.toThrow("Invalid action");
  expect(messages).toEqual([]);
});

test("dispatch registers synchronous replies before delivery and preserves literal arguments", async () => {
  const processor = new A2UIMessageProcessor({
    onMessage(message) {
      if (!("callAgentFunction" in message)) throw new Error("Unexpected message");
      const { functionCallId, callFunction } = message.callAgentFunction;
      expect(callFunction).toMatchObject({ "@call": "lookup", args: { items: [null, { "@@path": "/city" }, "Kyoto"] } });
      processor.process({ version: "1.0", agentFunctionResponse: { functionCallId, value: "received" } });
    },
  });
  processor.process(create);
  expect(await processor.runAction(surfaceId, {
    ...lookup, args: { items: [null, { "@@path": "/city" }, { "@path": "/city" }] },
  })).toBe("received");
});

test("inbound permission checks, failure isolation, void results and invalid envelopes", async () => {
  const functions = new Map<string, RendererFunction>([
    ["local", { execute: () => true }],
    ["noop", { allowedCallers: "agentOnly", execute: () => undefined }],
    ["template", { allowedCallers: "rendererOrAgent", execute: (_, ctx) => ctx.formatString("${/city}") }],
    ["broken", { allowedCallers: "agentOnly", execute: () => NaN }],
  ]);
  const { processor, messages } = setup({ resolveFunction: (_, name) => functions.get(name) });
  expect(processor.process({ version: "1.0", callRendererFunction: null })).toBe(false);
  expect(processor.process({ version: "1.0", callRendererFunction: { functionCallId: "bad" } })).toBe(false);
  expect(messages.shift()).toMatchObject({ rendererFunctionResponse: { functionCallId: "bad", error: { code: "INVALID_FUNCTION_CALL" } } });
  await expect(processor.runAction(surfaceId, { "@call": "noop" })).rejects.toThrow();
  processor.process(remove);
  processor.process(renderer("noop", true));
  expect(messages.shift()).toMatchObject({ rendererFunctionResponse: { error: { code: "INVALID_FUNCTION_CALL" } } });
  processor.process(create);
  for (const [name, expected] of [
    ["noop", { value: null }], ["template", { value: "Kyoto" }],
    ["broken", { error: { code: "EXPRESSION_ERROR" } }], ["local", { error: { code: "INVALID_FUNCTION_CALL" } }],
    ["missing", { error: { code: "INVALID_FUNCTION_CALL" } }],
  ] as const) {
    processor.process(renderer(name, name === "template"));
    await vi.waitFor(() => { expect(messages).toHaveLength(1); }, { interval: 1 });
    expect(messages.shift()).toMatchObject({ rendererFunctionResponse: { functionCallId: "test", ...expected } });
  }
});

test("deletion aborts pending work immediately and late responses cannot affect a reused surface", async () => {
  const { processor, messages } = setup();
  const result = processor.runAction(surfaceId, lookup);
  await vi.waitFor(() => { expect(messages).toHaveLength(1); });
  const request = messages.shift();
  if (!request || !("callAgentFunction" in request)) throw new Error("Missing request");
  processor.process(remove);
  processor.process(create);
  expect(processor.process({ version: "1.0", agentFunctionResponse: {
    functionCallId: request.callAgentFunction.functionCallId, value: "late",
  } })).toBe(false);
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(messages).toEqual([]);
});

test("timeouts release requests and report correlated errors for calls in both directions", async () => {
  for (const functionTimeoutMs of [0, 1.5, 2147483648]) expect(() => setup({ functionTimeoutMs })).toThrow(RangeError);
  vi.useFakeTimers();
  try {
    const { processor, messages } = setup({
      functionTimeoutMs: 20,
      resolveFunction: (_, name) => name === "slow"
        ? { allowedCallers: "agentOnly", execute: () => new Promise<never>(() => undefined) } : undefined,
    });
    const value = processor.bind(surfaceId, "string", lookup);
    processor.process(renderer("slow"));
    await vi.advanceTimersByTimeAsync(21);
    expect(await value).toBeNull();
    expect(messages).toContainEqual({ version: "1.0", rendererFunctionResponse: {
      functionCallId: "test", error: { code: "EXPRESSION_ERROR", message: "Renderer function failed" },
    } });
    expect(messages).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("transport errors, invalid results and missing channels do not leave pending requests", async () => {
  const offline = new A2UIMessageProcessor();
  offline.process(create);
  await expect(offline.runAction(surfaceId, lookup)).rejects.toThrow(/Cannot send/);
  const transport = setup({ onMessage: () => { throw new Error("network"); } });
  await expect(transport.processor.runAction(surfaceId, lookup)).rejects.toThrow("Agent transport failed");
  const processor = new A2UIMessageProcessor({
    onMessage(message) {
      if ("callAgentFunction" in message) processor.process({ version: "1.0", agentFunctionResponse: {
        functionCallId: message.callAgentFunction.functionCallId, error: { code: "FAULT", message: "Failed" },
      } });
    },
  });
  processor.process(create);
  expect(await processor.check(surfaceId, { condition: lookup })).toMatchObject({ code: "EXPRESSION_ERROR", valid: false });
  await expect(processor.runAction(surfaceId, lookup)).rejects.toMatchObject({ code: "EXPRESSION_ERROR" });
});
