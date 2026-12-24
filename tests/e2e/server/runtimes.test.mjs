import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";
import { Miniflare } from "miniflare";
import { build } from "vite";
import { createAGUIAdapter } from "omnichatkit/adapters/ag-ui";
import { A2UIMessageProcessor } from "omnichatkit/a2ui";
import worker from "./worker.mjs";

async function listen(t, server) {
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

const preview = resolve("temp/preview-project/frontend-modules-test");
async function nextRouter(t, backend) {
  const next = createRequire(resolve(preview, "package.json"))("next");
  const previous = process.env.OMNICHATKIT_PREVIEW_BACKEND;
  process.env.OMNICHATKIT_PREVIEW_BACKEND = backend;
  t.after(() => {
    if (previous === undefined) delete process.env.OMNICHATKIT_PREVIEW_BACKEND;
    else process.env.OMNICHATKIT_PREVIEW_BACKEND = previous;
  });
  const server = createServer();
  const origin = await listen(t, server);
  const app = next({ dir: preview, dev: false, hostname: "127.0.0.1", port: server.address().port });
  t.after(() => app.close());
  await app.prepare();
  server.on("request", app.getRequestHandler());
  return { url: origin + "/api/v1-chat" };
}

async function cloudflare(t, backend) {
  const bundle = await build({
    configFile: false, logLevel: "error",
    build: {
      write: false, minify: false, target: "es2022",
      rolldownOptions: { input: "tests/e2e/server/worker.mjs", preserveEntrySignatures: "strict" },
    },
  });
  const runtime = new Miniflare({
    workers: [{ config: {
      name: "chat", compatibilityDate: "2026-12-01",
      env: { BACKEND: { type: "text", value: backend } },
      manifest: {
        mainModule: "worker.mjs",
        modules: { "worker.mjs": { type: "esm", contents: bundle.output[0].code } },
      },
    }, dev: { unsafeRegisterWorker: false } }],
    host: "127.0.0.1", port: 0,
  });
  t.after(() => runtime.dispose());
  return { url: new URL("/api/v1-chat", await runtime.ready).href };
}

function nodeFetch(t, backend) {
  return {
    url: "http://localhost/api/v1-chat",
    fetch: (url, init) => worker.fetch(new globalThis.Request(url, init), { BACKEND: backend }),
  };
}

for (const [name, mount] of Object.entries({ nodeFetch, cloudflare, nextRouter })) {
  test(name + " streams an expanded AG-UI card and disconnects the agent on abort", {
    timeout: 30_000,
    skip: mount === nextRouter && !existsSync(preview) && "Local preview unavailable",
  }, async t => {
    const closed = Promise.withResolvers();
    const client = new globalThis.AbortController();
    const backend = await listen(t, createServer((request, response) => {
      request.resume();
      // workerd observes the downstream socket closing on its next write.
      const heartbeat = globalThis.setInterval(() => response.write(": ping\n\n"), 100);
      response.on("close", () => {
        globalThis.clearInterval(heartbeat);
        closed.resolve({ aborted: client.signal.aborted, ended: response.writableEnded });
      });
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-transform" });
      const emit = event => response.write("data: " + JSON.stringify(event) + "\n\n");
      emit({ type: "RUN_STARTED", threadId: "t1", runId: "r1" });
      emit({ type: "CUSTOM", name: "a2ui", value: { version: "1.0", createSurface: {
        surfaceId: "trip", components: [{ id: "root", component: "Platform", number: 4 }],
      } } });
      // Keep the socket open. A buffering proxy cannot deliver the card before EOF.
    }));
    const target = await mount(t, backend);
    const adapter = createAGUIAdapter({
      ...target, headers: { Origin: new URL(target.url).origin }, timeoutMs: 5000,
    });
    const events = adapter.send({
      threadId: "t1", runId: "r1", messages: [], state: {}, signal: client.signal,
    });
    try {
      assert.equal((await events.next()).value.type, "run-started");
      const card = (await events.next()).value;
      assert.equal(card.type, "a2ui");
      const renderer = new A2UIMessageProcessor();
      assert.equal(renderer.process(card.payload), true);
      const surface = renderer.getSurface("trip");
      assert.equal(surface.root.component, "Card");
      assert.equal(surface.getComponent(surface.root.child).text, "Platform 4");
    } finally {
      client.abort();
      await events.return();
    }
    assert.deepEqual(await closed.promise, { aborted: true, ended: false });
  });
}
