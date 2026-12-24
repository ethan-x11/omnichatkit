import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";

// Node's test runner accepts globs and files, but treats explicit directories as modules.
const paths = process.argv.slice(2);
if (paths[0] === "--") paths.shift();
if (!paths.length) paths.push("tests/e2e");
const files = paths.map(path => statSync(path).isDirectory() ? path + "/**/*.test.mjs" : path);
const result = spawnSync(process.execPath, ["--test", "--", ...files], { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
