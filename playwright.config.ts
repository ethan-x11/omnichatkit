import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:6007";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/{visual,e2e,perf}/**/*.spec.ts",
  use: { baseURL, reducedMotion: "reduce" },
  projects: [375, 768, 1280].map(width => ({
    name: `chromium-${String(width)}`,
    use: { browserName: "chromium", viewport: { width, height: 900 } },
  })),
  webServer: {
    command: "pnpm build:storybook && vite preview --outDir storybook-static --host 127.0.0.1 --port 6007 --strictPort",
    url: `${baseURL}/index.json`,
    timeout: 120_000,
  },
});
