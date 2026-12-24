import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:6011";
const fixture = "tests/perf --outDir ../../node_modules/.cache/omnichatkit-perf";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  workers: 1,
  use: { baseURL, browserName: "chromium", viewport: { width: 1280, height: 900 } },
  webServer: {
    cwd: "../..",
    command: `vite build ${fixture} --logLevel error && vite preview ${fixture} --host 127.0.0.1 --port 6011 --strictPort`,
    url: baseURL,
  },
});
