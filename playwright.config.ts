import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:6007";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/{visual,e2e}/**/*.spec.ts",
  // Tests share a baseline when they must end on the same picture. Fonts differ by platform.
  snapshotPathTemplate: "{testDir}/visual/baselines/{arg}-{projectName}-{platform}{ext}",
  // The default of 0.2 misses borders and surfaces that differ slightly in dark themes.
  expect: { toHaveScreenshot: { threshold: 0.02 } },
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
