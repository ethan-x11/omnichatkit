import { expect, test, vi } from "vitest";
import {
  A2UIMessageProcessor, validateRendererDataModel, validateRendererToAgent,
  type Action, type ActionMetadata, type A2UIRendererToAgentMessage,
} from "../../../../src/a2ui";

const surfaceId = "trip";
type Send = (message: A2UIRendererToAgentMessage, metadata?: ActionMetadata) => void;
const catalogId = "urn:travel";
const source = { id: "root", component: "Book", "@catalogId": catalogId };
const event = { name: "book", userMessage: { "@path": "/city" }, context: { rows: [{ "@path": "/city" }] } };
const create = (sendDataModel: boolean) => ({ version: "1.0", createSurface: {
  surfaceId, components: [source], sendDataModel, dataModel: { city: "Paris" },
} });

test.each([false, true])("sendDataModel=%s keeps current state separate from the action", async sendDataModel => {
  const onMessage = vi.fn<Send>();
  const processor = new A2UIMessageProcessor({ onMessage });
  expect(processor.process(create(sendDataModel))).toBe(true);
  processor.process({ version: "1.0", createSurface: { surfaceId: "private", sendDataModel: true, dataModel: { personal: 1 } } });
  const model = processor.getSurface(surfaceId)?.model;
  model?.update({ path: "/city", value: "Kyoto" });
  await processor.dispatchAction(surfaceId, source.id, { event });
  model?.update({ path: "/city", value: "Osaka" });
  const [message, metadata] = onMessage.mock.calls[0] ?? [];
  if (!message || !("action" in message)) throw new Error("Expected an event");
  expect(validateRendererToAgent(message)).toBe(true);
  expect(message).toEqual({ version: "1.0", action: {
    name: "book", userMessage: "Kyoto", context: { rows: ["Kyoto"] }, sourceComponentId: "root",
    surfaceId, timestamp: new Date(message.action.timestamp).toISOString(), catalogId,
  } });
  expect(metadata).toEqual({
    a2uiRendererCapabilities: processor.getRendererCapabilities(),
    ...(sendDataModel && { a2uiRendererDataModel: { version: "1.0", surfaces: { trip: { city: "Kyoto" } } } }),
  });
  if (sendDataModel) expect(validateRendererDataModel(metadata?.a2uiRendererDataModel)).toBe(true);
});

test("default catalog actions omit redundant IDs and local calls never sync", async () => {
  const onMessage = vi.fn<Send>();
  const processor = new A2UIMessageProcessor({ onMessage, resolveFunction: () => ({ execute: () => 123 }) });
  processor.process({ version: "1.0", createSurface: {
    surfaceId, sendDataModel: true, components: [{ id: "root", component: "Text", text: "Hello" }],
  } });
  expect(await processor.dispatchAction(surfaceId, "root", { functionCall: { "@call": "compute" } })).toBe(123);
  expect(onMessage).not.toHaveBeenCalled();
  await processor.dispatchAction(surfaceId, "root", { event: { name: "click" } });
  const message = onMessage.mock.calls[0]?.[0];
  if (!message || !("action" in message)) throw new Error("Expected an event");
  expect(message.action).toEqual({
    surfaceId, sourceComponentId: "root", name: "click", context: {}, timestamp: message.action.timestamp,
  });
});

test("malformed, unaddressed and stale events cannot send models", async () => {
  const onMessage = vi.fn();
  const processor = new A2UIMessageProcessor({ onMessage });
  const dispatch = (action: Action) => processor.dispatchAction(surfaceId, "root", action);
  await expect(dispatch({ event })).rejects.toThrow();
  processor.process(create(true));
  await expect(processor.dispatchAction(surfaceId, "absent", { event })).rejects.toThrow();
  await expect(dispatch({ event, functionCall: { "@call": "Book" } })).rejects.toThrow();
  const pending = dispatch({ event });
  processor.process({ version: "1.0", deleteSurface: { surfaceId } });
  processor.process(create(false));
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(onMessage).not.toHaveBeenCalled();
});

test("missing transport or unresolved user messages fail before sending", async () => {
  const processor = new A2UIMessageProcessor();
  processor.process(create(true));
  await expect(processor.dispatchAction(surfaceId, "root", { event })).rejects.toThrow(/transport/);
  const onMessage = vi.fn();
  const wired = new A2UIMessageProcessor({ onMessage });
  wired.process(create(true));
  await expect(wired.dispatchAction(surfaceId, "root", { event: { name: "book", userMessage: { "@path": "/absent" } } }))
    .rejects.toThrow(/resolved action/);
  expect(onMessage).not.toHaveBeenCalled();
});

test("a failed agent expression emits a correlated error without action metadata", async () => {
  const onMessage = vi.fn<Send>();
  const processor = new A2UIMessageProcessor({ onMessage });
  processor.process(create(true));
  onMessage.mockImplementationOnce(message => {
    if (!("callAgentFunction" in message)) throw new Error("Expected agent call");
    processor.process({ version: "1.0", agentFunctionResponse: {
      functionCallId: message.callAgentFunction.functionCallId, error: { code: "UNAVAILABLE", message: "No fare" },
    } });
  });
  await expect(processor.dispatchAction(surfaceId, "root", { event: { name: "book", context: { fare: { "@call": "price" } } } }))
    .rejects.toThrow("No fare");
  expect(onMessage).toHaveBeenCalledTimes(2);
  expect(onMessage.mock.calls[1]).toMatchObject([{ error: { code: "EXPRESSION_ERROR" } }]);
});
