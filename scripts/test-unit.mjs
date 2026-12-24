import { parseCLI, startVitest } from "vitest/node";

// pnpm forwards the separator in `pnpm test:unit -- <paths> --coverage` to Vitest.
const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
const { filter, options } = parseCLI(["vitest", "run", ...args]);
// Milestone gates select specific unit directories. Measure their matching source
// directories, leaving full-suite coverage and explicit CLI includes unchanged.
if (options.coverage?.enabled && !options.coverage.include && filter.length &&
    filter.every(path => /^tests\/unit\/(core|a2ui|server)(?:\/[\w-]+)?\/?$/.test(path))) {
  options.coverage.include = filter.map(path => path.replace(/^tests\/unit\//, "src/").replace(/\/$/, "") + "/**/*.{ts,tsx}");
}
const vitest = await startVitest("test", filter.length ? filter : ["tests/unit"], options);
await vitest.close();
