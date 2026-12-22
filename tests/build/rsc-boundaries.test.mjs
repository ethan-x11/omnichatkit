import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyBoundaries } from "../../scripts/verify-rsc-boundaries.mjs";

const { exports: entries } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url)));
const clients = new Set([".", "./ui", "./motion", "./a2ui/catalog-basic"]);
const files = new Map();
for (const [name, entry] of Object.entries(entries)) {
  if (typeof entry === "string") continue;
  for (const path of [entry.import, entry.require]) {
    files.set(path, clients.has(name) ? '"use client";\r\nrequire("react");' : '"use strict";');
  }
}

function check(changes = {}, manifest = entries) {
  const fixture = new Map([...files, ...Object.entries(changes)]);
  return verifyBoundaries(manifest, path => {
    if (!fixture.has(path)) throw new Error(`Missing ${path}`);
    return fixture.get(path);
  });
}

test("allows client React usage, unrelated packages, comments and ordinary strings", () => {
  check({
    "./dist/server/index.js": `// import "react";
      const example = 'require("react-dom")';
      import "react-markdown";`,
  });
});

test("requires the exact client banner on line one in both formats", () => {
  for (const name of clients) {
    for (const path of [entries[name].import, entries[name].require]) {
      for (const banner of ['\n"use client";', '"use client"; extra();', "'use client';", ""]) {
        assert.throws(() => check({ [path]: banner }), /line 1/);
      }
    }
  }
});

test("rejects client directives and React dependencies in universal modules", () => {
  for (const code of [
    '"use strict";\n\'use client\';',
    'import React from "react";',
    'import "react-dom/client";',
    'export { jsx } from "react/jsx-runtime";',
    'const renderer = require( /* runtime */ "react-dom");',
    'import("react-dom/server");',
    'import(`react/jsx-dev-runtime`);',
  ]) {
    assert.throws(() => check({ "./dist/adapters/mcp.cjs": code }), /adapters\/mcp\.cjs/);
  }
});

test("checks split chunks and terminates on cycles", () => {
  const cycle = {
    "./dist/core/index.js": 'export * from "../shared.js";',
    "./dist/shared.js": 'import "./core/index.js";',
  };
  check(cycle);
  assert.throws(() => check({ ...cycle, "./dist/shared.js": 'import "react";' }), /shared\.js/);
  assert.throws(() => check({
    "./dist/index.cjs": '"use client";\nrequire("./chunk.cjs");',
    "./dist/chunk.cjs": '"use strict";',
  }), /chunk\.cjs/);
  assert.throws(() => check({
    "./dist/index.js": '"use client";\nimport "./shared.js";',
    "./dist/core/index.js": 'import "../shared.js";',
    "./dist/shared.js": '"use client";',
  }), /shared\.js/);
});

test("fails closed on missing exports, missing chunks, and invalid JavaScript", () => {
  const partial = { ...entries };
  delete partial["./server"];
  assert.throws(() => check({}, partial), /server/);
  assert.throws(() => check({}, { ...entries, "./new": entries["."] }), /Unclassified export/);
  assert.throws(() => check({ "./dist/core/index.js": 'import "../../outside.js";' }), /Invalid build output path/);
  assert.throws(() => check({ "./dist/core/index.js": 'import "./missing.js";' }), /missing\.js/);
  assert.throws(() => check({ "./dist/a2ui/index.js": 'import {' }), /a2ui\/index\.js/);
});
