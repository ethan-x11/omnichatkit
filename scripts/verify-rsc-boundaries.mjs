import { readFileSync } from "node:fs";
import { posix, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const clients = new Set([".", "./ui", "./motion", "./a2ui/catalog-basic"]);
const universal = [
  "./core", "./a2ui", "./server", "./adapters/ag-ui", "./adapters/a2a",
  "./adapters/mcp", "./adapters/classic",
];

function moduleSpecifier(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (!ts.isCallExpression(node)) return;
  const callee = node.expression;
  if (callee.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(callee) && callee.text === "require")) {
    return node.arguments[0];
  }
}

function inspect(path, code, client) {
  if (client && !/^"use client";(?:\r?\n|$)/.test(code)) {
    throw new Error(`${path}: expected "use client"; on line 1`);
  }

  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const diagnostic = source.parseDiagnostics[0];
  if (diagnostic) throw new Error(`${path}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`);

  const chunks = [];
  function visit(node) {
    if (!client && ts.isExpressionStatement(node) &&
        ts.isStringLiteral(node.expression) && node.expression.text === "use client") {
      throw new Error(`${path}: unexpected "use client" directive in a universal module`);
    }
    const specifier = moduleSpecifier(node);
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const name = specifier.text;
      if (!client && /^react(?:-dom)?(?:\/|$)/.test(name)) {
        throw new Error(`${path}: universal module imports ${name}`);
      }
      if (name.startsWith(".") && /\.[cm]?js$/.test(name)) {
        chunks.push("./" + posix.join(posix.dirname(path), name));
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return chunks;
}

export function verifyBoundaries(entries, read) {
  // Check a shared chunk under each boundary that can reach it.
  const visited = new Set();
  function check(path, client) {
    if (!path.startsWith("./dist/") || path.includes("\\") || path.split("/").includes("..")) {
      throw new Error(`Invalid build output path: ${path}`);
    }
    const key = `${client}:${path}`;
    if (visited.has(key)) return;
    visited.add(key);
    for (const chunk of inspect(path, read(path), client)) check(chunk, client);
  }

  const names = new Set([...clients, ...universal]);
  for (const name of Object.keys(entries)) {
    if (!name.endsWith(".css") && !names.has(name)) throw new Error(`Unclassified export: ${name}`);
  }
  for (const name of names) {
    for (const [format, extension] of [["import", ".js"], ["require", ".cjs"]]) {
      const path = entries[name]?.[format];
      if (typeof path !== "string" || !path.endsWith(extension)) {
        throw new Error(`${name}: expected a ${extension} output for ${format}`);
      }
      check(path, clients.has(name));
    }
  }
  return visited.size;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const root = process.argv[2] ?? fileURLToPath(new URL("../", import.meta.url));
  const read = path => readFileSync(resolve(root, path), "utf8");
  const count = verifyBoundaries(JSON.parse(read("package.json")).exports, read);
  console.log(`RSC boundaries passed for ${count} JavaScript files (ESM and CommonJS).`);
}
