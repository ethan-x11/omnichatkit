import { parseCLI, startVitest } from "vitest/node";

// pnpm forwards the separator in `pnpm test:unit -- <paths> --coverage` to Vitest.
const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
const { filter, options } = parseCLI(["vitest", "run", ...args]);
const vitest = await startVitest("test", filter.length ? filter : ["tests/unit"], options);
await vitest.close();
