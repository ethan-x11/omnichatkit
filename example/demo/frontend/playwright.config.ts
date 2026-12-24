import {defineConfig} from "@playwright/test";
const baseURL=process.env.DEMO_URL??"http://127.0.0.1:3143";
export default defineConfig({
  testDir:"./tests",workers:2,reporter:"list",
  use:{baseURL,viewport:{width:1280,height:850},reducedMotion:"reduce"},
  globalSetup:process.env.DEMO_URL?undefined:"./tests/start-site.ts",
});
