import { defineConfig } from "@playwright/test";
import browserTests from "../../playwright.config";

const baseURL = "http://127.0.0.1:5174";
if (!browserTests.projects?.length) throw new Error("Missing preview viewport projects");

export default defineConfig({
  projects: browserTests.projects,
  use: { baseURL },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 5174",
    cwd: "../../temp/preview-project/frontend-modules-test",
    url: baseURL,
  },
});
