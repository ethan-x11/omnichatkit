import { expect, test, vi } from "vitest";
import {
  A2UIMessageProcessor, validateAgentToRenderer, validateRendererToAgent,
  type A2UIRendererToAgentMessage, type FunctionCall, type FunctionResponse, type RendererFunction,
} from "../../../src/a2ui";

const surfaceId = "trip";
const catalogId = "travel";
const basic = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const id = "job / 42 😀";
const request = (callFunction: FunctionCall, surface?: string) => ({
  version: "1.0", callRendererFunction: { functionCallId: id, callFunction, ...(surface && { surfaceId: surface }) },
});
const reply = (agentFunctionResponse: FunctionResponse) => ({ version: "1.0", agentFunctionResponse });

function setup() {
  const messages: A2UIRendererToAgentMessage[] = [];
  const secret = vi.fn(() => "private");
  const functions = new Map<string, RendererFunction>([
    ["echo", { allowedCallers: "rendererOrAgent", execute: args => args.value ?? null }],
    ["format", { allowedCallers: "agentOnly", execute: (args, ctx) => ctx.formatString(typeof args.value === "string" ? args.value : "") }],
    ["notify", { allowedCallers: "agentOnly", execute: () => undefined }],
    ["fail", { allowedCallers: "agentOnly", execute: () => { throw new Error("private"); } }],
    ["secret", { allowedCallers: "rendererOnly", execute: secret }],
    ["implicit", { execute: secret }],
  ]);
  const processor = new A2UIMessageProcessor({
    resolveFunction: (catalog, name) => catalog === catalogId ? functions.get(name) : undefined,
    onMessage: message => { messages.push(message); },
  });
  processor.process({ version: "1.0", createSurface: {
    surfaceId, catalogId, dataModel: { city: "Kyoto", template: "${secret()}", literal: { "@call": "secret" } },
  } });
  async function send(callFunction: FunctionCall, surface?: string) {
    const input = request(callFunction, surface);
    expect(validateAgentToRenderer(input)).toBe(true);
    expect(processor.process(input)).toBe(true);
    await vi.waitFor(() => { expect(messages).toHaveLength(1); }, { interval: 1 });
    const message = messages.shift();
    expect(validateRendererToAgent(message)).toBe(true);
    expect(message).toMatchObject({ rendererFunctionResponse: { functionCallId: id } });
    if (message && "rendererFunctionResponse" in message) return message.rendererFunctionResponse;
    throw new Error("Missing reply");
  }
  return { processor, messages, send, secret };
}

test("renderer calls honor the explicit catalog, scoped or empty model, and void responses", async () => {
  const { send, processor, messages } = setup();
  const call = { "@call": "echo", catalogId, args: { value: { "@path": "/city" } } };
  expect(await send(call, surfaceId)).toEqual({ functionCallId: id, value: "Kyoto" });
  expect(await send(call)).toEqual({ functionCallId: id, value: null });
  expect(await send({ "@call": "notify", catalogId })).toEqual({ functionCallId: id, value: null });
  expect(await send({ "@call": "format", catalogId, args: { value: "To ${echo(value:/city)}" } }, surfaceId))
    .toMatchObject({ value: "To Kyoto" });
  expect(await send({ "@call": "fail", catalogId })).toMatchObject({ error: { code: "EXPRESSION_ERROR" } });
  expect(processor.process(request({ "@call": "echo" }))).toBe(false);
  expect(messages).toEqual([{ version: "1.0", rendererFunctionResponse: {
    functionCallId: id, error: { code: "INVALID_FUNCTION_CALL", message: expect.any(String) as string },
  } }]);
});

test("agent permissions are enforced recursively in objects, arrays and evaluated templates", async () => {
  const { send, secret } = setup();
  const denied = { error: { code: "INVALID_FUNCTION_CALL" } };
  for (const call of [
    { "@call": "echo", catalogId: "unknown" }, { "@call": "unknown", catalogId },
    { "@call": "secret", catalogId }, { "@call": "implicit", catalogId },
    { "@call": "openUrl", catalogId: basic, args: { url: "https://example.org" } },
    { "@call": "echo", catalogId, args: { value: [{ inner: { "@call": "secret" } }] } },
    { "@call": "format", catalogId, args: { value: "${echo(value:secret())}" } },
    { "@call": "format", catalogId, args: { value: { "@path": "/template" } } },
  ]) expect(await send(call, surfaceId)).toMatchObject(denied);
  expect(await send({ "@call": "echo", catalogId }, "absent")).toMatchObject(denied);
  expect(await send({ "@call": "echo", catalogId, args: { value: { "@path": "/literal" } } }, surfaceId))
    .toMatchObject({ value: { "@call": "secret" } });
  expect(secret).not.toHaveBeenCalled();
});

test("resolved arguments go to the agent once, replies may arrive out of order and never replay", async () => {
  const { processor, messages } = setup();
  const call = { "@call": "fare", args: { city: { "@path": "/city" }, data: { "@path": "/literal" } } };
  const a = processor.bind(surfaceId, "number", call);
  const b = processor.runAction(surfaceId, { "@call": "reserve", catalogId: "rail" });
  await vi.waitFor(() => { expect(messages).toHaveLength(2); });
  const byName = (name: string) => {
    const entry = messages.find(m => "callAgentFunction" in m && m.callAgentFunction.callFunction["@call"] === name);
    if (!entry || !("callAgentFunction" in entry)) throw new Error("Missing call");
    expect(validateRendererToAgent(entry)).toBe(true);
    return entry.callAgentFunction;
  };
  const fare = byName("fare");
  const reserve = byName("reserve");
  expect(fare).toMatchObject({ surfaceId, callFunction: { catalogId, args: { city: "Kyoto", data: { "@@call": "secret" } } } });
  expect(reserve.callFunction.catalogId).toBe("rail");
  expect(reserve.functionCallId).not.toBe(fare.functionCallId);
  expect(processor.process(reply({ functionCallId: reserve.functionCallId, value: true }))).toBe(true);
  expect(processor.process(reply({ functionCallId: reserve.functionCallId, value: false }))).toBe(false);
  expect(await b).toBe(true);
  expect(processor.process(reply({ functionCallId: fare.functionCallId, value: 0 }))).toBe(true);
  expect(await a).toBe(0);
});

test("agent errors invalidate checks, null bindings and halt actions with the originating ID", async () => {
  const { processor, messages } = setup();
  const condition = { "@call": "allowed" };
  for (const mode of ["binding", "check", "action"]) {
    const result = mode === "binding" ? processor.bind(surfaceId, "boolean", condition)
      : mode === "check" ? processor.check(surfaceId, { condition }) : processor.runAction(surfaceId, condition);
    await vi.waitFor(() => { expect(messages).toHaveLength(1); });
    const call = messages.shift();
    if (!call || !("callAgentFunction" in call)) throw new Error("Missing call");
    const { functionCallId } = call.callAgentFunction;
    const failure = { functionCallId, code: "EXPRESSION_ERROR", message: "Offline" };
    processor.process(reply({ functionCallId, error: { code: "DOWN", message: "Offline" } }));
    if (mode === "check") {
      expect(await result).toMatchObject({ valid: false, severity: "error", ...failure });
      continue;
    }
    if (mode === "binding") expect(await result).toBeNull();
    else await expect(result).rejects.toMatchObject(failure);
    expect(messages).toEqual([{ version: "1.0", error: failure }]);
    expect(validateRendererToAgent(messages.pop())).toBe(true);
  }
});
