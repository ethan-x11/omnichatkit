import { randomUUID } from "node:crypto";
import { expect, test as base, type Page } from "@playwright/test";

type Fields = Record<string, unknown>;
/** The mock records exactly what reached the backend after the proxy. */
interface Entry { protocol: string; method?: string; path?: string; headers?: Record<string, string>; body?: Fields; closed?: boolean }
interface Thread {
  session: Fields & { id: string; title: string };
  messages: { id: string; role: string; parentId: string | null }[];
  surfaces?: { dataModel: Fields }[];
}

export const protocols = ["ag-ui", "a2a", "mcp", "classic"] as const;

interface Backend {
  open(options?: Record<string, string>): Promise<void>;
  log(protocol?: string): Promise<Entry[]>;
  release(): Promise<void>;
  sessions(): Promise<Thread[]>;
  /** Change a session the way another device would, without telling this page. */
  rename(id: string, title: string): Promise<void>;
}

export const test = base.extend<{ backend: Backend }>({
  backend: async ({ page, request }, use) => {
    const space = randomUUID();
    const control = `http://127.0.0.1:6014/${space}/control/`;
    await use({
      async open(options = {}) {
        await page.goto("/?" + new URLSearchParams({ space, ...options }).toString());
        await expect(composer(page)).toBeVisible();
      },
      async log(protocol) {
        const entries = await (await request.get(control + "log")).json() as Entry[];
        return protocol ? entries.filter(entry => entry.protocol === protocol) : entries;
      },
      async release() {
        await expect.poll(async () => (await (await request.post(control + "release")).json() as Fields).released).toBe(true);
      },
      async sessions() { return await (await request.get(control + "sessions")).json() as Thread[]; },
      async rename(id, title) { await request.post(control + "rename", { data: { id, title } }); },
    });
  },
});

export const composer = (page: Page) => page.getByRole("textbox", { name: "Message", exact: true });
export const replies = (page: Page) => page.locator('[data-slot="oc-message"][data-role="assistant"]');

export async function send(page: Page, prompt: string) {
  await composer(page).fill(prompt);
  await composer(page).press("Enter");
}

export { expect };
