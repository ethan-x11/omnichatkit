import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:6013";
const cache = "node_modules/.cache/omnichatkit-e2e";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  use: { baseURL, browserName: "chromium", reducedMotion: "reduce", viewport: { width: 1280, height: 900 } },
  webServer: {
    cwd: "../../..",
    command: `vite build tests/e2e/browser --outDir ../../../${cache} --emptyOutDir --logLevel error && ` +
      `node tests/e2e/browser/host.mjs ${cache} 6013 6014`,
    url: baseURL,
  },
});
