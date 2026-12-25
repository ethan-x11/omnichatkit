import { createServer } from "node:http";

// One mock backend speaks every protocol. Tests own a space, so parallel pages never share state.
const extension = "https://a2ui.org/a2a-extension/a2ui/v1.0";
const mimeType = "application/a2ui+json";
const mcpVersion = "2026-07-28";
export const railCatalog = "https://rail.example/catalogs/v1.json";

const spaces = new Map();
function space(name) {
  let entry = spaces.get(name);
  if (!entry) {
    entry = { log: [], gates: [], sessions: new Map(), keys: new Map() };
    spaces.set(name, entry);
  }
  return entry;
}

const envelope = message => ({ version: "1.0", ...message });

const fields = [
  { id: "name", component: "TextField", label: "Passenger", value: { "@path": "/name" } },
  { id: "pin", component: "TextField", label: "Card PIN", variant: "obscured", value: { "@path": "/pin" } },
];

function board({ seats, macro, form = [] }) {
  const platform = macro ? [{ id: "platform", component: "Platform", number: 4 }] : [
    { id: "platform", component: "Card", child: "platform_label" },
    { id: "platform_label", component: "Text", text: "Platform 4" },
  ];
  return envelope({ createSurface: { surfaceId: "board", sendDataModel: true, dataModel: { seats }, components: [
    { id: "root", component: "Column", children: ["platform", "fare", ...form.map(({ id }) => id), "hold", "doors"] },
    ...form,
    ...platform,
    { id: "fare", component: "Text", text: { "@call": "fare", catalogId: railCatalog, args: { seats: { "@path": "/seats" } } } },
    { id: "hold", component: "Button", child: "hold_label", action: { event: { name: "hold", context: { seats: { "@path": "/seats" } } } } },
    { id: "hold_label", component: "Text", text: "Hold seats" },
    { id: "doors", component: "Text", text: "Doors not assigned" },
  ] } });
}

/** Agent side of the bidirectional channel. Each renderer message returns zero or more agent messages. */
function answer(message) {
  if ("callAgentFunction" in message) {
    const { functionCallId, callFunction } = message.callAgentFunction;
    const { seats } = callFunction.args;
    return [envelope({ agentFunctionResponse: seats > 0
      ? { functionCallId, value: "Fare ¥" + (seats * 4500).toLocaleString("en-US") }
      : { functionCallId, error: { code: "SOLD_OUT", message: "No seats left" } } })];
  }
  if ("action" in message) {
    const { surfaceId, context } = message.action;
    return [
      envelope({ updateComponents: { surfaceId, components: [
        { id: "hold", component: "Text", text: `Held ${context.seats} seats` },
      ] } }),
      envelope({ callRendererFunction: { surfaceId, functionCallId: "doors-1",
        callFunction: { "@call": "doorSide", catalogId: railCatalog, args: { platform: 4 } } } }),
    ];
  }
  if ("rendererFunctionResponse" in message) {
    const { value } = message.rendererFunctionResponse;
    return [envelope({ updateComponents: { surfaceId: "board", components: [
      { id: "doors", component: "Text", text: `Doors open on the ${value}` },
    ] } })];
  }
  return [];
}

/** Wider than a phone, so the table has to scroll inside its own card. */
const departures = ["Hikari 503", "Nozomi 17"].map((train, index) => ({
  train, departure: `08:1${index}`, arrival: `10:3${index}`, platform: index + 11, destination: "Shin-Osaka", operator: "JR Central",
}));

/** Protocol-neutral turns. A null step waits until the test releases it. */
function* turn(prompt, macro) {
  if (prompt === "Trains" || prompt === "Sold out") {
    yield { text: "Looking up trains." };
    yield null;
    yield { a2ui: board({ seats: prompt === "Trains" ? 2 : 0, macro }) };
    yield { text: " Found one." };
  } else if (prompt === "Booking") {
    yield { a2ui: board({ seats: 2, macro, form: fields }) };
    yield { text: "Please complete the form." };
  } else if (prompt === "Reserve") {
    yield { tool: { toolCallId: "reserve-1", toolName: "reserveSeats", input: { seats: 2 } } };
  } else if (prompt === "Timetable") {
    yield { tool: { toolCallId: "timetable-1", toolName: "findDepartures", input: { from: "Kyoto" }, result: departures } };
    yield { text: "Two trains leave soon." };
  } else if (prompt === "Drop") {
    yield { text: "Checking the timetable" };
    yield null;
    yield { drop: true };
  } else if (prompt.startsWith("Write a title")) {
    if (prompt.includes("User: Osaka")) yield null;
    yield { text: "\"Autumn by" };
    yield { text: " train.\"" };
  } else {
    yield { text: `You said ${prompt}.` };
  }
}

const json = (response, status, body, headers = {}) => {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(body === undefined ? undefined : JSON.stringify(body));
};

function stream(state, response) {
  const entry = { protocol: "stream", closed: false };
  state.log.push(entry);
  response.on("close", () => { if (!response.writableEnded) entry.closed = true; });
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-transform" });
  return data => response.write("data: " + (typeof data === "string" ? data : JSON.stringify(data)) + "\n\n");
}

const released = state => new Promise(resolve => { state.gates.push(resolve); });

async function play(steps, state, response, emit) {
  for (const step of steps) {
    if (response.destroyed) return false;
    if (!step) await released(state);
    else if (step.drop) { response.destroy(); return false; }
    else emit(step);
  }
  return !response.destroyed;
}

/** Report what the client tool returned, to prove edited arguments travelled with the result. */
function* reservation(args, result) {
  yield { text: result.status === "denied" ? "No seats were reserved."
    : `Reserved ${args.seats} seats under ${result.code}.` };
}

async function agUI(state, response, body) {
  const last = body.messages.at(-1);
  const call = body.messages.at(-2)?.toolCalls?.[0];
  const steps = last.role === "tool"
    ? reservation(JSON.parse(call.function.arguments), JSON.parse(last.content)) : turn(last.content, true);
  const emit = stream(state, response);
  emit({ type: "RUN_STARTED", threadId: body.threadId, runId: body.runId });
  const messageId = body.runId + "-text";
  const done = await play(steps, state, response, ({ text, a2ui, tool }) => {
    if (text) emit({ type: "TEXT_MESSAGE_CONTENT", messageId, delta: text });
    if (a2ui) emit({ type: "CUSTOM", name: "a2ui", value: a2ui });
    if (tool) {
      const { toolCallId } = tool;
      emit({ type: "TOOL_CALL_START", toolCallId, toolCallName: tool.toolName });
      for (const delta of JSON.stringify(tool.input).match(/.{1,5}/gu)) emit({ type: "TOOL_CALL_ARGS", toolCallId, delta });
      emit({ type: "TOOL_CALL_END", toolCallId });
      if (tool.result) emit({ type: "TOOL_CALL_RESULT", messageId: toolCallId + "-result", toolCallId, content: JSON.stringify(tool.result) });
    }
  });
  if (!done) return;
  emit({ type: "RUN_FINISHED", threadId: body.threadId, runId: body.runId });
  response.end();
}

/** Vercel AI SDK UI messages carry a tool call and its output in one assistant part. */
async function classic(state, response, body) {
  const last = body.messages.at(-1);
  const tool = last.parts.find(part => part.type.startsWith("tool-"));
  if (body.messages.some(message => !["user", "assistant", "system"].includes(message.role)) ||
      (last.role === "assistant" && tool?.state !== "output-available")) {
    json(response, 400, { error: "Expected AI SDK UI messages" });
    return;
  }
  const emit = stream(state, response);
  emit({ type: "start" });
  const steps = tool ? reservation(tool.input, tool.output) : turn(last.parts[0].text, true);
  const done = await play(steps, state, response, step => {
    if (step.text) emit({ type: "text-delta", id: "answer", delta: step.text });
    if (step.a2ui) emit({ type: "data-a2ui", data: step.a2ui });
    if (step.tool) emit({ type: "tool-input-available", ...step.tool });
  });
  if (!done) return;
  emit({ type: "finish" });
  emit("[DONE]");
  response.end();
}

async function a2a(state, response, body, headers) {
  const reply = result => ({ jsonrpc: "2.0", id: body.id, ...result });
  // The specification treats a missing version as 0.3, so a v1.0 agent must reject it.
  if (headers["a2a-version"] !== "1.0" || headers["x-a2a-extensions"] !== extension) {
    json(response, 200, reply({ error: { code: -32009, message: "Version or extension not supported" } }));
    return;
  }
  const { message } = body.params;
  const [part] = message.parts;
  const data = messages => ({ data: messages, metadata: { mimeType } });
  if (part.metadata?.mimeType === mimeType) {
    const parts = [data(part.data.flatMap(answer))];
    json(response, 200, reply({ result: { message: { messageId: "reply", role: "ROLE_AGENT", parts } } }));
    return;
  }
  const emit = stream(state, response);
  const taskId = message.messageId;
  const update = state => ({ taskId, contextId: message.contextId, status: { state } });
  emit(reply({ result: { task: { id: taskId, ...update("TASK_STATE_WORKING") } } }));
  const done = await play(turn(part.text, false), state, response, step => {
    emit(reply({ result: { artifactUpdate: { taskId, artifact: {
      artifactId: "answer", parts: [step.text ? { text: step.text } : data([step.a2ui])],
    } } } }));
  });
  if (!done) return;
  emit(reply({ result: { statusUpdate: update("TASK_STATE_COMPLETED") } }));
  response.end();
}

const template = "a2ui://rail/board";
const visibility = visible => ({ _meta: { "org.a2ui/ui": { visibility: visible } } });
const tools = [
  { name: "rail_chat", _meta: { "org.a2ui/ui": { visibility: ["model"] } } },
  ...["a2ui_action", "a2ui_error", "a2ui_call_function", "a2ui_function_response"].map(name => ({ name, ...visibility(["app"]) })),
];
const envelopes = {
  a2ui_action: "action", a2ui_error: "error", a2ui_call_function: "callAgentFunction",
  a2ui_function_response: "rendererFunctionResponse",
};

async function mcp(state, response, { id, method, params }, headers) {
  const reply = result => { json(response, 200, { jsonrpc: "2.0", id, result: { resultType: "complete", ...result } }); };
  const name = params.name ?? params.uri;
  // Streamable HTTP servers reject requests whose headers disagree with the body.
  if (headers["mcp-protocol-version"] !== mcpVersion || headers["mcp-method"] !== method || headers["mcp-name"] !== name) {
    json(response, 400, { jsonrpc: "2.0", id, error: { code: -32020, message: "Header mismatch" } });
    return;
  }
  if (method === "tools/list") reply({ tools });
  else if (method === "resources/read") {
    // The template carries a placeholder model. Structured content supplies the live one.
    reply({ contents: [{ uri: name, mimeType, text: JSON.stringify([board({ seats: 1, macro: false })]) }] });
  } else if (name === "rail_chat") {
    const content = [];
    const extra = {};
    const done = await play(turn(params.arguments.prompt, false), state, response, ({ text, a2ui }) => {
      if (text) content.push({ type: "text", text });
      if (a2ui) {
        extra._meta = { "org.a2ui/ui": { resourceUri: template } };
        extra.structuredContent = a2ui.createSurface.dataModel;
      }
    });
    if (done) reply({ content, ...extra });
  } else {
    const messages = answer({ [envelopes[name]]: params.arguments });
    reply({ content: [], _meta: { "org.a2ui/ui": { messages } } });
  }
}

/** A sessions API with strong ETags. Every accepted write creates a new version. */
function sessionsAPI(state, request, response, [id, child], body) {
  const { sessions, keys } = state;
  const { method } = request;
  const send = thread => { json(response, 200, thread.session, { etag: thread.etag }); };
  const bump = thread => { thread.etag = `"${String(Number(thread.etag.slice(1, -1)) + 1)}"`; };
  if (!id) {
    if (method === "GET") {
      json(response, 200, { sessions: [...sessions.values()].map(({ session, etag }) => ({ ...session, etag })), nextCursor: null });
      return;
    }
    const key = request.headers["idempotency-key"];
    let thread = sessions.get(keys.get(key));
    if (!thread) {
      const next = "session-" + String(sessions.size + 1);
      thread = { session: { ...body, id: next }, messages: [], etag: '"1"' };
      sessions.set(next, thread);
      keys.set(key, next);
    }
    send(thread);
    return;
  }
  const thread = sessions.get(id);
  if (!thread) { json(response, 404, { error: "Unknown session" }); return; }
  if (method === "GET") { json(response, 200, { session: thread.session, messages: thread.messages, surfaces: thread.surfaces }, { etag: thread.etag }); return; }
  if (child === "surfaces") {
    const next = new Map(thread.surfaces?.map(surface => [surface.surfaceId, surface]));
    for (const surface of body.surfaces) next.set(surface.surfaceId, surface);
    for (const surfaceId of body.removedIds) next.delete(surfaceId);
    thread.surfaces = [...next.values()];
    response.writeHead(204).end();
    return;
  }
  if (request.headers["if-match"] !== thread.etag) { json(response, 412, { error: "Stale version" }); return; }
  if (child === "messages") {
    const known = new Set(thread.messages.map(message => message.id));
    thread.messages.push(...body.messages.filter(message => !known.has(message.id)));
    bump(thread);
    json(response, 200, { etag: thread.etag }, { etag: thread.etag });
  } else if (method === "PATCH") {
    Object.assign(thread.session, body);
    bump(thread);
    send(thread);
  } else {
    sessions.delete(id);
    response.writeHead(204).end();
  }
}

/** Only the tests call these, directly rather than through the proxy. */
function control(state, response, action, body) {
  if (action === "log") json(response, 200, state.log);
  else if (action === "sessions") json(response, 200, [...state.sessions.values()]);
  else if (action === "release") {
    const next = state.gates.shift();
    next?.();
    json(response, 200, { released: !!next });
  } else {
    // Another device renames the session.
    const thread = state.sessions.get(body.id);
    thread.session.title = body.title;
    thread.etag = `"${String(Number(thread.etag.slice(1, -1)) + 1)}"`;
    json(response, 200, { etag: thread.etag });
  }
}

const protocols = { "ag-ui": agUI, a2a, mcp, classic };

export const agent = createServer((request, response) => {
  void (async () => {
    const [name, route, ...rest] = request.url.split("?")[0].slice(1).split("/").map(decodeURIComponent);
    const state = space(name);
    let text = "";
    for await (const chunk of request.setEncoding("utf8")) text += chunk;
    const body = text ? JSON.parse(text) : undefined;
    if (route === "control") { control(state, response, rest[0], body); return; }
    const { method, headers } = request;
    state.log.push({ protocol: route, method, path: rest.join("/"), headers, body });
    if (route === "sessions") sessionsAPI(state, request, response, rest, body);
    else if (route === "ag-ui" && rest[0] === "envelopes") json(response, 200, answer(body.envelope));
    else await protocols[route](state, response, body, headers);
  })().catch(error => {
    console.error(error);
    if (response.headersSent) response.destroy();
    else json(response, 500, { error: "Mock failed" });
  });
});
