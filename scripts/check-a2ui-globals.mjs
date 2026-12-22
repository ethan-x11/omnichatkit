import ts from "typescript";

// Browser globals have no import edges for dependency-cruiser to inspect.
const files = ts.sys.readDirectory("src/a2ui", [".ts", ".tsx", ".js"], ["catalog-basic"]);
const program = ts.createProgram(files, { allowJs: true, noResolve: true, types: [], target: ts.ScriptTarget.ES2022 });
const checker = program.getTypeChecker();

for (const path of files) {
  const source = program.getSourceFile(path);
  function visit(node) {
    if (ts.isIdentifier(node) && (node.text === "window" || node.text === "document")) {
      const symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
      if (symbol?.declarations?.some(d => program.isSourceFileDefaultLibrary(d.getSourceFile()))) {
        const { line, character } = source.getLineAndCharacterOfPosition(node.getStart());
        console.error(`${path}:${line + 1}:${character + 1} A2UI engine cannot use the ${node.text} global`);
        process.exitCode = 1;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
