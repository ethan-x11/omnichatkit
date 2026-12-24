import type { JsonValue } from "../core/state/types";
import type { TransportSendRequest } from "../core/transport";

type Fields = Record<string, JsonValue>;

export interface ChatApiSchema {
  apiRequestSchema?: {
    messagesKey?: string;
    userMessageKey?: string;
    extraBody?: Fields;
    transform?: (payload: Fields) => Fields;
  };
  apiResponseSchema?: {
    /** A singular path such as reply.text or $.choices[0].delta.content. */
    contentPath?: string;
    transform?: (raw: Fields) => { content: string; role?: string };
  };
}

export function fields(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Classic object");
  return value as Fields;
}

export function string(value: unknown): string {
  if (typeof value !== "string") throw new Error("Invalid Classic string");
  return value;
}

export function identifier(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Invalid Classic identifier");
  return value;
}

/** AI SDK messages have no tool role. A finished call and its result share one assistant part. */
function uiMessages(messages: TransportSendRequest["messages"]): Fields[] {
  const calls = messages.flatMap(({ toolCalls }) => Array.isArray(toolCalls) ? toolCalls.map(call => fields(call).id) : []);
  const results = new Map(messages.filter(({ role, toolCallId }) => role === "tool" && toolCallId !== undefined &&
    calls.includes(toolCallId)).map(message => [message.toolCallId, message]));
  return messages.filter(message => results.get(message.toolCallId) !== message).map(({ content, toolCalls, ...message }) => {
    if (message.parts !== undefined) return message;
    if (!Array.isArray(toolCalls)) return { ...message, parts: [{ type: "text", text: string(content) }] };
    return { ...message, parts: toolCalls.map(call => {
      const { id, function: definition } = fields(call);
      const { name, arguments: input } = fields(definition);
      return { type: "tool-" + identifier(name), toolCallId: identifier(id), state: "output-available",
        input: JSON.parse(string(input)) as JsonValue, output: JSON.parse(string(results.get(id)?.content)) as JsonValue };
    }) };
  });
}

export function requestBody(request: TransportSendRequest, schema?: ChatApiSchema) {
  const { messages, threadId, forwardedProps, streaming } = request;
  const params = streaming === undefined ? forwardedProps : { ...forwardedProps, stream: streaming };
  if (!schema) {
    return {
      ...params, id: identifier(threadId), trigger: "submit-message", messages: uiMessages(messages),
    };
  }
  const { messagesKey = "messages", userMessageKey, extraBody, transform } = schema.apiRequestSchema ?? {};
  const body: Fields = { ...extraBody, [identifier(messagesKey)]: [...messages], ...params };
  if (userMessageKey !== undefined) {
    const user = messages.slice().reverse().find(message => message.role === "user");
    body[identifier(userMessageKey)] = string(user?.content ?? "");
  }
  return transform ? fields(transform(body)) : body;
}

/** Compile property and numeric index selectors only. No expression evaluation or prototype traversal. */
export function responseText(schema?: ChatApiSchema["apiResponseSchema"]) {
  if (schema?.transform) {
    const transform = schema.transform;
    return (value: unknown) => string(transform(fields(value)).content);
  }
  const path = schema?.contentPath ?? "content";
  const source = path.startsWith("$") ? path.slice(1) : "." + path;
  const keys: string[] = [];
  const selector = /\.([\w-]+)|\[(0|[1-9]\d*)\]/uy;
  while (selector.lastIndex < source.length) {
    const match = selector.exec(source);
    const key = match?.[1] ?? match?.[2];
    if (!key || ["constructor", "prototype", "__proto__"].includes(key)) throw new Error("Invalid Classic content path");
    keys.push(key);
  }
  return (value: unknown) => {
    let current = value;
    for (const key of keys) {
      if (!current || typeof current !== "object" || !Object.hasOwn(current, key)) throw new Error("Missing Classic content");
      current = (current as Fields)[key];
    }
    return string(current);
  };
}
