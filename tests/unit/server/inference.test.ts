import { expect, test, vi } from "vitest";
import {
  createInferenceFormatAdapter, InferenceValidationError, MacroExpander, validateWithRetry,
  type InferenceFormatAdapter, type InferenceOptions, type ValidationRetryOptions,
} from "../../../src/server";

const open = { version: "1.0", createSurface: { surfaceId: "trip", dataModel: { city: "京都" } } };
const close = { version: "1.0", deleteSurface: { surfaceId: "trip" } };
const invalid = { version: "1.0", deleteSurface: {} };
const bytes = (value: string) => Array.from(new TextEncoder().encode(value), byte => Uint8Array.of(byte));
const frame = (payload: unknown) => ({ type: "a2ui", payload });

async function collect(options: InferenceOptions, input: Parameters<InferenceFormatAdapter["parseStream"]>[0]) {
  const output = [];
  for await (const event of createInferenceFormatAdapter(options).parseStream(input)) output.push(event);
  return output;
}

test("JSONL emits a complete batch in order across UTF-8 and line boundaries", async () => {
  const data = "\r\n" + JSON.stringify([open, close]) + "\r" + JSON.stringify(open);
  expect(await collect({ format: "jsonl" }, bytes(data))).toEqual([frame(open), frame(close), frame(open)]);
});

test("SSE handles comments, multiline fields, text and termination without consuming another chunk", async () => {
  const released = vi.fn();
  async function* events() {
    try {
      yield Promise.resolve(": ping\r\n\r\nid: 42\n\nevent: text\ndata: Boarding\n\n");
      yield* bytes("data: " + JSON.stringify(open, null, 2).replaceAll("\n", "\ndata: ") + "\r\n\r\n");
      yield "data: [DONE]\n\n";
      throw new Error("read past termination");
    } finally { released(); }
  }
  expect(await collect({ format: "sse" }, events())).toEqual([{ type: "text", text: "Boarding" }, frame(open)]);
  expect(released).toHaveBeenCalledOnce();
});

test("Express streams surrounding prose while compiling multiple split tags in order", async () => {
  const compileExpress = vi.fn((dsl: string) => Promise.resolve(dsl === "first" ? [open, close] : open));
  const source = "A <b>京都<a2ui>first</a2ui><a2ui>second</a2ui> B<a2";
  const result = await collect({ format: "express", compileExpress }, bytes(source));
  expect(compileExpress.mock.calls).toEqual([["first"], ["second"]]);
  expect(result.filter(item => item.type === "a2ui")).toEqual([frame(open), frame(close), frame(open)]);
  expect(result.map(item => item.type === "text" ? item.text : "|").join("")).toBe("A <b>京都||| B<a2");
});

test("Express yields text before EOF and never leaks a truncated DSL block", async () => {
  const compileExpress = vi.fn(() => open);
  const parser = createInferenceFormatAdapter({ format: "express", compileExpress });
  const iterator = parser.parseStream(["Ready<a2", "ui>unfinished"])[Symbol.asyncIterator]();
  expect((await iterator.next()).value).toEqual({ type: "text", text: "Ready" });
  await expect(iterator.next()).rejects.toThrow(/Unclosed/);
  expect(compileExpress).not.toHaveBeenCalled();
});

test("invalid input, encoding, oversized frames and compiler failures stop the stream", async () => {
  const compiler = () => { throw new Error("compiler unavailable"); };
  const options = { format: "express", compileExpress: compiler } as const;
  await expect(collect(options, ["<a2ui>bad</a2ui>"])).rejects.toThrow("compiler unavailable");
  await expect(collect(options, ["<a2ui>", "x".repeat(2097153)])).rejects.toThrow(RangeError);
  await expect(collect(options, [Uint8Array.of(255)])).rejects.toThrow();
  await expect(collect({ format: "jsonl" }, ["a".repeat(2097153)])).rejects.toThrow(RangeError);
  await expect(collect({ format: "jsonl" }, ["{"])).rejects.toThrow(InferenceValidationError);
  await expect(validateWithRetry([])).rejects.toThrow(InferenceValidationError);
  await expect(validateWithRetry(new Array<unknown>(1))).rejects.toThrow(InferenceValidationError);
  await expect(validateWithRetry(Infinity)).rejects.toThrow(InferenceValidationError);
});

test("returns structured diagnostics and emits only the corrected batch", async () => {
  const retry = vi.fn<NonNullable<ValidationRetryOptions["retry"]>>(({ attempt }) => Promise.resolve(attempt === 1 ? invalid : open));
  const result = await collect({ format: "jsonl", retry }, [JSON.stringify(invalid)]);
  expect(result).toEqual([frame(open)]);
  expect(retry).toHaveBeenCalledTimes(2);
  const first = retry.mock.calls[0]?.[0];
  expect(first?.attempt).toBe(1);
  expect(first?.errors).toContainEqual(expect.objectContaining({ instancePath: "/deleteSurface", keyword: "required" }));
});

test("preserves surrogate pairs in string chunks and literal whitespace in SSE text", async () => {
  const text = JSON.stringify({ version: "1.0", updateDataModel: { surfaceId: "trip", value: "🚆" } });
  const parts = text.split("");
  expect(await collect({ format: "jsonl" }, parts)).toEqual([frame(JSON.parse(text))]);
  expect(await collect({ format: "sse" }, ["event: text\ndata:  \n\n"])).toEqual([{ type: "text", text: " " }]);
});

test("flushes isolated UTF-16 lead surrogates at binary boundaries and EOF", async () => {
  const options = { format: "express", compileExpress: () => open } as const;
  const output = await collect(options, ["\uD800", Uint8Array.of(65), "\uD800"]);
  expect(output.map(chunk => chunk.type === "text" && chunk.text).join("")).toBe("\uFFFDA\uFFFD");
});

test("malformed JSON can be corrected once and non-schema errors never trigger retries", async () => {
  const retry = vi.fn(() => JSON.stringify(open));
  expect(await validateWithRetry("{", { retry, maxRetries: 1 })).toEqual([open]);
  const macroExpander = new MacroExpander([]);
  await expect(validateWithRetry(close, { macroExpander, retry })).rejects.toThrow("Unknown surface");
  expect(retry).toHaveBeenCalledOnce();
});

test("invalid adapter configurations are rejected before reading input", () => {
  for (const format of ["express", "other"]) {
    expect(() => createInferenceFormatAdapter({ format } as InferenceOptions)).toThrow(TypeError);
  }
});

test("caps retry attempts and propagates callback failures", async () => {
  const retry = vi.fn(() => invalid);
  await expect(validateWithRetry(invalid, { retry })).rejects.toThrow(InferenceValidationError);
  expect(retry).toHaveBeenCalledTimes(2);
  retry.mockClear();
  await expect(validateWithRetry(invalid, { retry, maxRetries: 0 })).rejects.toThrow(InferenceValidationError);
  expect(retry).not.toHaveBeenCalled();
  for (const maxRetries of [-1, 0.5, 3, Infinity]) {
    await expect(validateWithRetry(open, { maxRetries })).rejects.toThrow(RangeError);
  }
  await expect(validateWithRetry(invalid, { retry: () => Promise.reject(new Error("offline")) })).rejects.toThrow("offline");
});

test("invalid expanded output rolls back the batch before retry and never reaches the client", async () => {
  const macroExpander = new MacroExpander([{
    name: "Ticket", properties: {},
    expand: ({ id }) => [{ id, component: "Surface" }],
  }]);
  const compileExpress = () => [open, { version: "1.0", updateComponents: {
    surfaceId: "trip", components: [{ id: "root", component: "Ticket" }],
  } }];
  const retry = vi.fn(() => {
    expect(macroExpander.surfaceCatalogs.size).toBe(0);
    return open;
  });
  expect(await collect({ format: "express", macroExpander, compileExpress, retry }, ["<a2ui>ticket</a2ui>"]))
    .toEqual([frame(open)]);
  expect(retry).toHaveBeenCalledOnce();
  expect(macroExpander.surfaceCatalogs.has("trip")).toBe(true);
});
