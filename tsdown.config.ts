import { defineConfig, type UserConfig } from "tsdown";

const shared = {
  root: "src",
  platform: "neutral",
  target: "es2022",
  format: ["esm", "cjs"],
  fixedExtension: false,
  sourcemap: true,
  dts: { sourcemap: true },
} satisfies UserConfig;

export default defineConfig([
  {
    ...shared,
    entry: [
      "src/index.ts",
      "src/ui/index.ts",
      "src/motion/index.ts",
      "src/a2ui/catalog-basic/index.ts",
    ],
    banner: { js: '"use client";' },
    copy: ["src/styles/styles.css", "src/styles/tokens.css", "src/styles/css.d.cts"],
    deps: { neverBundle: ["react", "react-dom"] },
  },
  {
    ...shared,
    entry: [
      "src/core/index.ts",
      "src/a2ui/index.ts",
      "src/server/index.ts",
      "src/adapters/ag-ui.ts",
      "src/adapters/a2a.ts",
      "src/adapters/mcp.ts",
      "src/adapters/classic.ts",
    ],
  },
]);
