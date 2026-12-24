import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { A2UIMessageProcessor } from "../../../dist/a2ui/index.js";
import { createOmniChatHandler, MacroExpander } from "../../../dist/server/index.js";

test("a session's expanded ticket reaches the renderer across two HTTP turns", { timeout: 10_000 }, async t => {
  const agent = createServer((request, response) => {
    const create = request.url === "/start";
    const components = [{ id: "root", component: "Ticket", city: create ? "Kyoto" : "Tokyo" }];
    const key = create ? "createSurface" : "updateComponents";
    response.writeHead(200, { "content-type": "application/x-ndjson" });
    response.end(JSON.stringify({ version: "1.0", [key]: { surfaceId: "trip", components } }) + "\n");
  });
  t.after(() => {
    agent.close();
    agent.closeAllConnections();
  });
  agent.listen(0, "127.0.0.1");
  await once(agent, "listening");
  const session = new MacroExpander([{
    name: "Ticket", properties: { city: { type: "string" } }, required: ["city"],
    validate: call => typeof call.city === "string",
    expand: ({ id, city }) => [
      { id: id + "_city", component: "Text", text: city },
      { id, component: "Card", child: id + "_city" },
    ],
  }]);
  const handler = createOmniChatHandler({
    backendUrl: "http://127.0.0.1:" + agent.address().port,
    macroExpander: () => session,
  });
  const renderer = new A2UIMessageProcessor();
  for (const [path, city] of [["start", "Kyoto"], ["change", "Tokyo"]]) {
    const result = await handler(new globalThis.Request("https://host.test/api/" + path, {
      signal: globalThis.AbortSignal.timeout(5000),
    }));
    assert.equal(result.status, 200);
    const frame = await result.json();
    assert.equal(renderer.process(frame), true);
    const surface = renderer.getSurface("trip");
    assert.equal(surface.root.component, "Card");
    assert.equal(surface.getComponent("root_city").text, city);
  }
});
