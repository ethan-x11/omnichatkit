import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";

function run(...args) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode ||= result.status ?? 1;
}

// Node's test runner accepts globs and files, but treats explicit directories as modules.
const paths = process.argv.slice(2);
if (paths[0] === "--") paths.shift();
const all = !paths.length;
if (all) paths.push("tests/e2e/server");
run("--test", "--", ...paths.map(path => statSync(path).isDirectory() ? path + "/**/*.test.mjs" : path));
// Browser chats against the built package, the server proxy and one mock agent per protocol.
if (all) run(fileURLToPath(import.meta.resolve("@playwright/test/cli")), "test", "--config", "tests/e2e/browser/playwright.config.ts");
