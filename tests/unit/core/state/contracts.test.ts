import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";

test("core state contracts typecheck without React, DOM or ambient Node types", () => {
  const fixture = fileURLToPath(new URL("./contracts.ts", import.meta.url));
  const program = ts.createProgram([fixture], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    noEmit: true,
    lib: ["lib.es2022.d.ts"],
    types: [],
  });
  const errors = ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), {
    getCanonicalFileName: path => path,
    getCurrentDirectory: () => ts.sys.getCurrentDirectory(),
    getNewLine: () => "\n",
  });
  expect(errors).toBe("");
  const dependencies = program.getSourceFiles().map(file => file.fileName);
  expect(dependencies.filter(path => /node_modules\/(?:@types\/)?react(?:-dom)?\//.test(path))).toEqual([]);
});
