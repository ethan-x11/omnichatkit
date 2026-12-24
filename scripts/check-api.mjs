// Compares the built declarations with the reviewed reports in etc/.
// After an intended API change, run `pnpm check:api --update` and commit the reports.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CompilerState, Extractor, ExtractorConfig } from "@microsoft/api-extractor";
import ts from "typescript";

const suffix = ".api.md";

function read(path) {
  return readFileSync(path, "utf8").replaceAll("\r\n", "\n");
}

/** TypeScript orders the members of inferred unions differently between builds. The order has no meaning. */
function sortUnions(report) {
  const source = report.slice(report.indexOf("```ts") + 5, report.lastIndexOf("```"));
  const file = ts.createSourceFile("report.ts", source, ts.ScriptTarget.Latest);
  function print(node, start, end) {
    if (ts.isUnionTypeNode(node)) {
      return node.types.map(type => print(type, type.getStart(file), type.end)).sort().join(" | ");
    }
    let text = "";
    let position = start;
    node.forEachChild(child => {
      const childStart = child.getStart(file);
      text += source.slice(position, childStart) + print(child, childStart, child.end);
      position = child.end;
    });
    return text + source.slice(position, end);
  }
  return print(file, 0, source.length);
}

/** Returns one message per problem. Updating rewrites changed reports and removes unused ones. */
export function checkApi(root, { update = false, log = console.log } = {}) {
  const configPath = join(root, "api-extractor.json");
  const manifestPath = join(root, "package.json");
  const pkg = JSON.parse(readFileSync(manifestPath, "utf8"));
  const entries = Object.entries(pkg.exports).filter(([subpath]) => !subpath.endsWith(".css")).map(([subpath, { types }]) => {
    const name = subpath === "." ? pkg.name : subpath.slice(2).replaceAll("/", "-");
    const configObject = ExtractorConfig.loadFile(configPath);
    configObject.mainEntryPointFilePath = join(root, types.import);
    configObject.apiReport.reportFileName = name;
    const config = ExtractorConfig.prepare({
      configObject, configObjectFullPath: configPath, packageJsonFullPath: manifestPath,
    });
    return { subpath, config, file: name + suffix };
  });
  const [first] = entries;
  if (!first) throw new Error("package.json exports no JavaScript entries");
  const { reportFolder, reportTempFolder } = first.config;
  const compilerState = CompilerState.create(first.config, {
    additionalEntryPoints: entries.map(({ config }) => config.mainEntryPointFilePath),
  });
  const problems = [];

  for (const { subpath, config, file } of entries) {
    const messages = [];
    let diff = "";
    Extractor.invoke(config, {
      compilerState,
      printApiReportDiff: true,
      messageCallback(message) {
        message.handled = true;
        const { logLevel, messageId, text } = message;
        if (messageId === "console-api-report-diff") diff = text;
        // The checks below cover the report status. API Extractor suggests copying files by hand.
        else if (!messageId.startsWith("console-api-report-") && ["error", "warning"].includes(logLevel)) messages.push(text);
      },
    });
    problems.push(...messages.map(text => `${subpath}: ${text}`));

    const path = join(reportFolder, file);
    const report = read(join(reportTempFolder, file));
    const missing = !existsSync(path);
    if (!missing && sortUnions(read(path)) === sortUnions(report)) {
      log(`Matches  ${file}`);
    } else if (!update) {
      problems.push(`${subpath}: ${missing ? "no API report" : `the public API differs from its report\n${diff}`}`);
    } else if (messages.length === 0) {
      mkdirSync(reportFolder, { recursive: true });
      writeFileSync(path, report);
      log(`Updated  ${file}`);
    }
  }

  const expected = new Set(entries.map(({ file }) => file));
  for (const file of existsSync(reportFolder) ? readdirSync(reportFolder) : []) {
    if (!file.endsWith(suffix) || expected.has(file)) continue;
    if (update) {
      rmSync(join(reportFolder, file));
      log(`Removed  ${file}`);
    } else {
      problems.push(`${file}: package.json no longer exports this entry`);
    }
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2).filter(arg => arg !== "--");
  if (args.some(arg => arg !== "--update")) throw new Error(`Unknown arguments: ${args.join(" ")}`);
  const problems = checkApi(fileURLToPath(new URL("../", import.meta.url)), { update: args.length > 0 });
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    console.error("Review the changes. If they are intended, run `pnpm check:api --update` and commit etc/.");
    process.exitCode = 1;
  }
}
