import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          environment: "node",
          include: ["tests/{unit,conformance,security}/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "jsdom",
          environment: "jsdom",
          include: ["tests/unit/**/*.test.tsx", "tests/{components,a11y}/**/*.test.{ts,tsx}"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/{core,a2ui,server}/**/*.{ts,tsx}"],
      thresholds: {
        "src/core/**": { branches: 95 },
        "src/a2ui/**": { branches: 95 },
        "src/server/**": { branches: 95 },
      },
    },
  },
});
