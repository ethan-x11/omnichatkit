import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { createOmniChatHandler, MacroExpander } from "omnichatkit/server";
import { agent } from "./agent.mjs";

const [root, port, agentPort] = process.argv.slice(2);
const origin = "http://127.0.0.1:" + port;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

// One expander per chat, as the server guide requires. The space stands in for a verified session.
const expanders = new Map();
function expander(name) {
  let session = expanders.get(name);
  if (!session) {
    session = new MacroExpander([{
      name: "Platform", properties: { number: { type: "integer" } }, required: ["number"],
      validate: call => Number.isInteger(call.number),
      expand: ({ id, number }) => [
        { id, component: "Card", child: id + "_label" },
        { id: id + "_label", component: "Text", text: "Platform " + number },
      ],
    }]);
    expanders.set(name, session);
  }
  return session;
}

const handler = createOmniChatHandler({
  backendUrl: "http://127.0.0.1:" + agentPort,
  macroExpander({ request }) {
    const [, , name, route] = new URL(request.url).pathname.split("/");
    return route === "sessions" ? undefined : expander(name);
  },
});

async function proxy(incoming, outgoing) {
  const client = new globalThis.AbortController();
  outgoing.on("close", () => { client.abort(); });
  const { method, headers } = incoming;
  const response = await handler(new globalThis.Request(origin + incoming.url, {
    method, headers, signal: client.signal, duplex: "half",
    ...(method !== "GET" && { body: Readable.toWeb(incoming) }),
  }));
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  if (!response.body) { outgoing.end(); return; }
  for await (const chunk of response.body) outgoing.write(chunk);
  outgoing.end();
}

agent.listen(Number(agentPort), "127.0.0.1");
createServer((request, response) => {
  if (request.url.startsWith("/api/")) {
    // A dropped upstream must reach the browser as a broken reply, not a clean end.
    proxy(request, response).catch(() => { response.destroy(); });
    return;
  }
  const { pathname } = new URL(request.url, origin);
  const file = resolve(join(root, pathname === "/" ? "index.html" : pathname));
  if (!file.startsWith(resolve(root)) || !existsSync(file)) { response.writeHead(404).end(); return; }
  response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(response);
}).listen(Number(port), "127.0.0.1");
