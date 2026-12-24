// Checks the files that npm would publish. Run `pnpm build` first.
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const documents = ["LICENSE", "README.md", "package.json"];
const published = /^dist\/.+\.(?:(?:js|cjs|d\.ts|d\.cts)(?:\.map)?|css)$/;
const privateText = [
  ["a local path", /\b[a-z]:(?:\\\\?|\/)(?:users|igloo_projects)\b|file:\/\/\/|\/(?:home|Users)\/[\w.-]+\//i],
  ["a credential", /\b(?:sk-[\w-]{20,}|gh[opsu]_\w{20,}|npm_\w{30,}|AKIA[A-Z\d]{16})\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

function listPack(root) {
  const output = execSync("pnpm pack --dry-run --json", {
    cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], timeout: 60_000,
  });
  return JSON.parse(output).files.map(({ path }) => path);
}

function targets(value) {
  return typeof value === "string" ? [value.slice(2)] : Object.values(value).flatMap(targets);
}

/** Follows entry points through relative imports and source maps. */
function reachable(entries, contents) {
  const found = new Set();
  const queue = [...entries];
  for (let path = queue.pop(); path; path = queue.pop()) {
    if (found.has(path) || !contents.has(path)) continue;
    found.add(path);
    if (path.endsWith(".map")) continue;
    const text = contents.get(path);
    for (const [, specifier] of text.matchAll(/["'`](\.{1,2}\/[^"'`\s]+)["'`]/g)) {
      const target = posix.join(posix.dirname(path), specifier);
      // Declarations import "./file.js", which TypeScript reads from "./file.d.ts".
      queue.push(/\.d\.c?ts$/.test(path) ? target.replace(/(?:\.d)?\.(c?)(?:js|ts)$/, ".d.$1ts") : target);
    }
    queue.push(`${path}.map`);
  }
  return found;
}

/** Returns one message per problem. */
export function checkPack(root, { list = listPack } = {}) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const files = list(root);
  const packed = new Set(files);
  const problems = [];

  const built = existsSync(join(root, "dist"))
    ? readdirSync(join(root, "dist"), { recursive: true, withFileTypes: true }).filter(item => item.isFile())
      .map(item => join(item.parentPath, item.name).slice(root.length).replaceAll("\\", "/").replace(/^\//, ""))
    : [];
  for (const path of [...documents, ...built]) if (!packed.has(path)) problems.push(`${path}: missing from the package`);

  const contents = new Map();
  for (const path of files) {
    if (!documents.includes(path) && !published.test(path)) problems.push(`${path}: unexpected file`);
    contents.set(path, readFileSync(join(root, path), "utf8"));
  }
  const entries = targets([pkg.main, pkg.types, pkg.exports]);
  for (const path of entries) if (!packed.has(path)) problems.push(`${path}: package.json refers to a missing file`);
  const used = reachable(entries, contents);

  for (const [path, text] of contents) {
    if (published.test(path) && !used.has(path)) problems.push(`${path}: no entry point uses this file`);
    for (const [name, pattern] of privateText) if (pattern.test(text)) problems.push(`${path}: contains ${name}`);
    if (!path.endsWith(".map")) continue;
    for (const source of JSON.parse(text).sources) {
      const target = posix.join(posix.dirname(path), source);
      if (!target.startsWith("src/") || !existsSync(join(root, target))) problems.push(`${path}: maps to ${source} outside src`);
    }
  }

  for (const name of ["preinstall", "install", "postinstall"]) {
    if (pkg.scripts?.[name]) problems.push(`package.json: "${name}" would run for every user`);
  }
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) {
    for (const [name, range] of Object.entries(pkg[field] ?? {})) {
      if (/^(?:file|link|workspace|portal|git|https?):/.test(range)) problems.push(`package.json: ${name} uses ${range}`);
    }
  }
  if (!readFileSync(join(root, "CHANGELOG.md"), "utf8").split(/\r?\n/).includes(`## ${pkg.version}`)) {
    problems.push(`CHANGELOG.md: no notes for ${pkg.version}`);
  }
  const client = /clientInfo["']?: \{\s*name: "omnichatkit",\s*version: "([^"]+)"/;
  for (const path of ["dist/adapters/mcp.js", "dist/adapters/mcp.cjs"]) {
    const version = client.exec(contents.get(path) ?? "")?.[1];
    if (version !== pkg.version) problems.push(`${path}: reports version ${version}, expected ${pkg.version}`);
  }
  return problems;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const problems = checkPack(fileURLToPath(new URL("../", import.meta.url)));
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  } else console.log("The package contains only its entry points, their files, the README and the license.");
}
