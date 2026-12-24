import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:6012";
const fixture = "tests/a11y/browser --outDir ../../../node_modules/.cache/omnichatkit-a11y";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  use: { baseURL, browserName: "chromium" },
  projects: [375, 768, 1280].map(width => ({
    name: `chromium-${String(width)}`, use: { viewport: { width, height: 900 } },
  })),
  webServer: {
    cwd: "../../..",
    command: `vite build ${fixture} --logLevel error && vite preview ${fixture} --host 127.0.0.1 --port 6012 --strictPort`,
    url: baseURL,
  },
});
