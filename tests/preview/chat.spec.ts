import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const route = "/v1-preview/chat";

function completion(content: string) {
  return { contentType: "text/event-stream", body: "data: " + JSON.stringify({ choices: [{ delta: { content } }] }) +
    "\n\ndata: [DONE]\n\n" };
}

test("typing dots animate only while waiting and respect reduced motion", async ({ page }) => {
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/models", request => request.fulfill({ json: { data: [{ id: "local/test" }] } }));
  await page.route("**/api/chat", async request => {
    await waiting;
    await request.fulfill(completion("The train is on time."));
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(route);
  await page.getByRole("button", { name: "Standalone" }).click();
  await page.getByRole("button", { name: "Travel guide On" }).click();
  await page.getByRole("option", { name: /local\/test/ }).click();
  await page.getByLabel("Message", { exact: true }).fill("Train status?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const typing = page.getByRole("status", { name: "Assistant is typing" });
  const animations = () => typing.evaluate(el => el.getAnimations({ subtree: true }).length);
  try {
    await expect(typing).toBeVisible();
    await expect.poll(animations).toBe(3);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(animations).toBe(0);
    await expect(typing).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText("The train is on time.")).toBeVisible();
  await expect(typing).toHaveCount(0);
});

test("hover and focus reveal copy for both roles and edit only for the user", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      writeText: (text: string) => { document.body.dataset.copied = text; return Promise.resolve(); },
    } });
  });
  await page.goto(route);
  await page.mouse.move(0, 0);
  for (const name of ["You", "Assistant"]) {
    const message = page.getByRole("article", { name });
    const actions = message.locator('[data-slot="oc-message-actions"]');
    const bubble = message.locator('[data-slot="oc-message-bubble"]');
    const copy = message.getByRole("button", { name: "Copy" });
    const edit = message.getByRole("button", { name: "Edit" });
    if (await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)) {
      await expect(actions).toHaveCSS("opacity", "0");
    }
    await bubble.hover();
    await expect(actions).toHaveCSS("opacity", "1");
    await expect(edit).toHaveCount(name === "You" ? 1 : 0);
    expect(await copy.evaluate(node => node.getBoundingClientRect().top))
      .toBeGreaterThanOrEqual(await bubble.evaluate(node => node.getBoundingClientRect().bottom));
    await copy.click();
    await expect(page.locator("body")).toHaveAttribute("data-copied", name === "You" ? /fastest train/ : /^The \*\*08:40/);
    await expect(message.getByRole("button", { name: "Copied" })).toBeVisible();
    await page.mouse.move(0, 0);
    await (name === "You" ? edit : message.getByRole("button", { name: "Regenerate" })).focus();
    await expect(actions).toHaveCSS("opacity", "1");
  }
});

test("review, branch, edit and interrupt a streaming reply", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => { errors.push(error.message); });
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const messages = page.getByRole("region", { name: "Messages" });
  const user = page.getByRole("article", { name: "You" });
  const edit = user.getByRole("button", { name: "Edit" });
  await button("Thought for 4.2 s").click();
  await expect(button("Thought for 4.2 s")).toHaveAttribute("aria-expanded", "true");
  await expect(messages).toContainText("Compared three sample departures");
  await button("Next branch").press("Enter");
  await expect(messages).toContainText("2 / 2");
  await expect(messages).toContainText("later departure");
  await button("Previous branch").press("Enter");
  await button("Regenerate").press("Enter");
  await expect(messages).toContainText("3 / 3");
  await expect(edit).toBeDisabled();
  await button("Stop").click();
  await user.hover();
  await edit.click();
  const editor = page.getByLabel("Edit message");
  await editor.fill("Earlier departure?");
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  await user.hover();
  await edit.click();
  await editor.fill("Later train?");
  await button("Save and send").click();
  await expect(messages).toContainText("carriage 4");
  await expect(messages).toContainText("Later train?");
  await user.hover();
  await button("Previous branch").click();
  await expect(messages).toContainText("fastest train");
  await expect(messages).toContainText("3 / 3");
  expect(errors).toEqual([]);
});

test("changing modalities rechecks files before send and Enter submits a multiline draft", async ({ page }) => {
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const message = page.getByRole("textbox", { name: "Message" });
  await page.locator("input[type=file]").setInputFiles({
    name: "map.png", mimeType: "image/png", buffer: Buffer.from("sample"),
  });
  await expect(button("Remove map.png")).toBeVisible();
  await button("Travel guide On").click();
  await page.getByRole("option", { name: /Text only/ }).click();
  await expect(page.getByText("Switched to Text only")).toBeVisible();
  await expect(button("Attach files")).toBeDisabled();
  await expect(button("Send")).toBeDisabled();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Remove unsupported");
  await button("Remove map.png").click();
  await expect(alert).toHaveCount(0);
  await message.fill("Train");
  await message.press("Shift+Enter");
  await message.pressSequentially("times");
  await expect(message).toHaveValue("Train\ntimes");
  await message.press("Enter");
  await expect(message).toHaveValue("");
  await expect(page.getByRole("region", { name: "Messages" })).toContainText("carriage 4");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("attachment previews keep the draft, expand images and remove only the chosen file", async ({ page }) => {
  await page.goto(route);
  await checkAttachments(page);
});

test("Standalone supports the same attachment picker, previews and sending", async ({ page }) => {
  await page.goto(route);
  await page.getByRole("button", { name: "Standalone" }).click();
  await checkAttachments(page);
});

async function checkAttachments(page: Page) {
  const input = page.locator("input[type=file]");
  const draft = page.getByLabel("Message", { exact: true });
  await draft.fill("Check this route");
  await expect(input).toHaveAttribute("accept", "image/*,.pdf,.docx,.xlsx,text/plain");
  await input.setInputFiles({ name: "script.js", mimeType: "text/javascript", buffer: Buffer.from("sample") });
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Supported files");
  const name = "coastal-rail-route-".repeat(6) + "diagram.png";
  const png = await page.evaluate(() => document.createElement("canvas").toDataURL().split(",")[1] ?? "");
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach files" }).click();
  await (await choosing).setFiles([
    { name, mimeType: "image/png", buffer: Buffer.from(png, "base64") },
    { name: "timetable.PDF", mimeType: "application/pdf", buffer: Buffer.alloc(1536) },
  ]);
  const preview = page.getByRole("button", { name: "Preview " + name });
  await expect(preview).toBeVisible();
  await expect(page.getByText("1.5 KB", { exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(alert).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await preview.press("Enter");
  const dialog = page.getByRole("dialog", { name });
  await expect(dialog.getByRole("img", { name })).toBeVisible();
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  await page.getByRole("button", { name: "Remove timetable.PDF" }).click();
  await expect(draft).toHaveValue("Check this route");
  await page.getByRole("button", { name: "Send" }).click();
  const messages = page.getByRole("region", { name: "Messages" });
  await expect(messages.getByRole("button", { name: "Preview " + name })).toBeVisible();
  await expect(messages).not.toContainText("timetable.PDF");
  await expect(messages).toContainText("Attachment received");
  await expect(page.getByRole("button", { name: "Remove " + name })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

test("model search, parameters and negotiated limits work by keyboard", async ({ page }) => {
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Model settings").press("Enter");
  const picker = page.getByRole("dialog", { name: "Choose a model" });
  const search = picker.getByRole("searchbox");
  await expect(search).toBeFocused();
  await expect(picker).toBeInViewport({ ratio: 1 });
  await picker.getByLabel("Temperature").fill("0");
  await picker.getByLabel("Top P").fill("0.85");
  await picker.getByLabel("Max output tokens").fill("512");
  await picker.getByLabel("Reasoning effort").selectOption("off");
  await page.keyboard.press("Escape");
  await expect(button("Model settings")).toBeFocused();
  await button("Model settings").click();
  await expect(picker.getByLabel("Temperature")).toHaveValue("0");
  await expect(picker.getByLabel("Top P")).toHaveValue("0.85");
  await expect(picker.getByLabel("Max output tokens")).toHaveValue("512");
  await expect(picker.getByLabel("Reasoning effort")).toHaveValue("off");
  await search.fill("unknown");
  await expect(picker.getByText("No matching models")).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await search.fill("fast");
  await search.press("ArrowDown");
  const text = picker.getByRole("option", { name: /Text only/ });
  await expect(text).toBeFocused();
  await text.press("Enter");
  await expect(picker).toBeHidden();
  await button("Model settings").click();
  await expect(text).toHaveAttribute("aria-selected", "true");
  await expect(picker.getByLabel("Reasoning effort")).toBeDisabled();
  await expect(picker).toContainText("Unavailable for Text only: attachments");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await button("Close").click();
  await button("Next branch").press("Enter");
  await expect(page.getByText("Switched to Text only")).toHaveCount(0);
  await button("Previous branch").press("Enter");
  await expect(page.getByText("Switched to Text only")).toHaveCount(1);
});

test("dictation distinguishes startup, recording, cancellation and denied access", async ({ page }) => {
  await page.addInitScript(() => {
    class Recognition {
      onaudiostart?: () => void;
      onerror?: () => void;
      onend?: () => void;
      start() {
        window.addEventListener("mic-start", () => this.onaudiostart?.(), { once: true });
        window.addEventListener("mic-error", () => this.onerror?.(), { once: true });
      }
      abort() { this.onend?.(); }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
  });
  await page.goto(route);
  const mic = page.getByRole("button", { name: "Dictate message" });
  const cancel = page.getByRole("button", { name: /Listening · Cancel dictation/ });
  const animations = () => cancel.evaluate(node => node.getAnimations({ subtree: true }).length);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const transitions = await mic.evaluateHandle(node => {
    const started = new Set<string>();
    node.addEventListener("transitionrun", event => {
      if (event instanceof TransitionEvent) started.add(event.propertyName);
    });
    return started;
  });
  await mic.click();
  await expect(page.getByRole("button", { name: /Starting microphone/ })).toBeVisible();
  await expect(cancel).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("mic-start")));
  await expect(cancel.locator('[data-slot="oc-voice-wave"]')).toBeVisible();
  await expect(cancel.getByText("Listening")).toBeHidden();
  await expect(cancel.locator("svg:visible")).toHaveCount(0);
  await expect.poll(() => transitions.evaluate(set => set.has("opacity"))).toBe(true);
  await expect(cancel).toHaveAttribute("aria-pressed", "true");
  await cancel.hover();
  await expect(cancel).toHaveCSS("background-color", "rgb(181, 29, 57)");
  await expect.poll(animations).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Mic label" }).click();
  await expect.poll(() => transitions.evaluate(set => set.has("width"))).toBe(true);
  await expect(cancel.getByText("Listening")).toBeVisible();
  await expect(cancel.getByText("Listening")).toHaveCSS("opacity", "1");
  await expect(page.getByText("Listening", { exact: true })).toHaveCount(1);
  await expect(cancel.locator('[data-slot="oc-voice-wave"]')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(animations).toBe(0);
  await expect(cancel).toBeVisible();
  await cancel.click();
  await expect(cancel).toHaveCount(0);
  await expect(mic.locator("svg:visible")).toHaveCount(1);
  await expect(mic.locator('[data-slot="oc-voice-wave"]')).toBeHidden();
  await mic.click();
  await page.evaluate(() => window.dispatchEvent(new Event("mic-error")));
  await expect(page.getByText(/Could not dictate/)).toBeVisible();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
});

test("the composer adds dictated text only on request and shows Send for a draft", async ({ page }) => {
  await page.addInitScript(() => {
    class Recognition {
      onresult?: (event: unknown) => void;
      onend?: () => void;
      start() {
        queueMicrotask(() => {
          this.onresult?.({ results: [[{ transcript: "Train times" }]] });
          this.onend?.();
        });
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
  });
  await page.goto(route);
  const draft = page.getByLabel("Message", { exact: true });
  const send = page.getByRole("button", { name: "Send", exact: true });
  await expect(send).toHaveCount(0);
  await page.getByRole("button", { name: "Dictate message" }).press("Enter");
  await expect(draft).toHaveValue("Train times");
  await expect(send).toBeEnabled();
  const height = await draft.evaluate(el => el.clientHeight);
  await draft.fill("Train times\nfor the weekend\nfrom Kyoto");
  expect(await draft.evaluate(el => el.clientHeight)).toBeGreaterThan(height);
  await draft.clear();
  await expect(send).toHaveCount(0);
});

test("non-streaming replies arrive together with separate reasoning and switching back preserves history", async ({ page }) => {
  await page.route("**/api/models", route => route.fulfill({ json: { data: [{ id: "local/chat" }] } }));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/chat", async route => {
    const body = route.request().postDataJSON() as { stream: boolean };
    if (body.stream) return route.fulfill(completion("Second reply"));
    await gate;
    await route.fulfill({ json: { choices: [{ message: { content: "First reply", reasoning_content: "Trip details" } }] } });
  });
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Standalone").click();
  await button("Travel guide On").click();
  await page.getByRole("option", { name: /local\/chat/ }).click();
  const toggle = button("Streaming");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  const input = page.getByLabel("Message", { exact: true });
  await input.fill("First");
  const first = page.waitForRequest("**/api/chat");
  await button("Send").click();
  try {
    expect((await first).postDataJSON()).toMatchObject({ stream: false });
    await expect(page.getByRole("status", { name: "Assistant is typing" })).toBeVisible();
    await expect(page.locator('[data-slot="oc-reasoning"]')).toHaveCount(0);
    await toggle.click();
  } finally {
    release();
  }
  await expect(page.getByText("First reply")).toBeVisible();
  await button("Thought").click();
  await expect(page.getByText("Trip details")).toBeVisible();
  await button("Show past thoughts").click();
  await expect(page.locator('[data-slot="oc-reasoning"]')).toHaveCount(0);
  await expect(page.getByText("First reply")).toBeVisible();
  await input.fill("Next");
  const second = page.waitForRequest("**/api/chat");
  await button("Send").click();
  expect((await second).postDataJSON()).toMatchObject({ stream: true, messages: [
    { content: "First" }, { content: "First reply" }, { content: "Next" },
  ] });
  await expect(page.getByText("Second reply")).toBeVisible();
});

test("a non-boolean stream option is rejected before inference", async ({ request }) => {
  const response = await request.post("/api/chat", { data: { model: "test", messages: [], stream: "false" } });
  expect(response.status()).toBe(400);
});

for (const mode of ["provider", "standalone"]) {
  test(`Travel guide thinking switches off and back on in ${mode} mode`, async ({ page }) => {
    await page.goto(route);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    if (mode === "standalone") await button("Standalone").click();
    for (const setting of ["Off", "On"]) {
      await button(setting === "Off" ? "Travel guide On" : "Travel guide Off").click();
      const thinking = page.getByRole("combobox", { name: "Thinking", exact: true });
      await expect(thinking.locator("option:enabled")).toHaveText(["Off", "On"]);
      await thinking.selectOption({ label: setting });
      await page.keyboard.press("Escape");
      await expect(button("Travel guide " + setting)).toBeVisible();
      await page.getByLabel("Message", { exact: true }).fill("Next departure with thinking " + setting);
      await button("Send").click();
      const reply = page.getByRole("article", { name: "Assistant" }).last();
      await expect(reply).toContainText("carriage 4", { timeout: 10000 });
      await expect(button("Stop")).toHaveCount(0);
      await expect(reply.locator('[data-slot="oc-reasoning"]')).toHaveCount(setting === "On" ? 1 : 0);
      if (mode === "standalone") await expect(reply).toContainText("Check platform");
    }
  });
}

test("binary thinking streams into a separate disclosure before the answer and stays out of history", async ({ page }) => {
  await page.route("**/api/models", request => request.fulfill({ json: { data: [
    { id: "local/binary", reasoning: { allowed_options: ["off", "on"], default: "on" } },
  ] } }));
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, init) => {
      if (url !== "/api/chat") return original(url, init);
      if (typeof init?.body !== "string") throw new Error("Expected JSON chat request");
      document.body.dataset.request = init.body;
      if (init.body.includes('"reasoning_effort":"off"')) {
        return Promise.resolve(new Response('data: {"choices":[{"delta":{"content":"At noon."}}]}\n\ndata: [DONE]\n\n'));
      }
      return Promise.resolve(new Response(new ReadableStream({
        start(controller) {
          const emit = (text: string) => { controller.enqueue(new TextEncoder().encode(text)); };
          emit('data: {"choices":[{"delta":{"reasoning_');
          emit('content":"Checking"}}]}\r\n\r\n');
          window.addEventListener("phase", () => {
            emit('data: {"choices":[{"delta":{"reasoning_content":" schedules."}}]}\n\n');
          }, { once: true });
          window.addEventListener("heading", () => {
            emit('data: {"choices":[{"delta":{"reasoning_content":"\\n**Comparing "}}]}\n\n');
            emit('data: {"choices":[{"delta":{"reasoning_content":"connections**\\nDetails follow."}}]}\n\n');
          }, { once: true });
          window.addEventListener("answer", () => {
            emit('data: {"choices":[{"delta":{"content":"Take the express."}}]}\n\ndata: [DONE]\n\n');
            controller.close();
          }, { once: true });
        },
      }), { headers: { "Content-Type": "text/event-stream" } }));
    };
  });
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Standalone").click();
  await button("Travel guide On").click();
  await page.getByRole("option", { name: /local\/binary/ }).click();
  await expect(button("binary On")).toBeVisible();
  const input = page.getByLabel("Message", { exact: true });
  await input.fill("Which train?");
  await button("Send").click();
  const thinking = button("Thinking…");
  await expect(thinking).toHaveAttribute("aria-expanded", "false");
  await button("binary On").click();
  const properties = page.locator('[data-slot="oc-model-properties"]');
  for (const name of ["Thinking", "Response length"]) {
    const field = properties.getByRole("combobox", { name, exact: true });
    await expect(field).toBeDisabled();
    await expect(field).toHaveCSS("opacity", "0");
    await expect(properties.locator("label").filter({ hasText: name }).locator("small")).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await thinking.click();
  await expect(page.getByText("Checking", { exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("phase")));
  await expect(button("Checking schedules")).toHaveAttribute("aria-expanded", "true");
  await page.evaluate(() => window.dispatchEvent(new Event("heading")));
  await expect(button("Comparing connections")).toHaveAttribute("aria-expanded", "true");
  await button("Show past thoughts").click();
  await expect(button("Comparing connections")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tagline = page.locator('[data-slot="oc-thinking"]');
  const star = page.locator('[data-slot="oc-reasoning"][data-state="thinking"] svg').first();
  await expect.poll(() => star.evaluate(el => getComputedStyle(el).animationName)).toBe("none");
  await expect(page.getByText("Take the express.")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("answer")));
  await expect(tagline).toHaveCount(0);
  await expect(page.getByText("Take the express.")).toBeVisible();
  await expect(page.locator('[data-slot="oc-reasoning"]')).toHaveCount(0);
  await button("Show past thoughts").click();
  const thought = page.getByRole("button", { name: /Thought for/ }).last();
  await thought.click();
  await expect(page.getByText("Checking schedules.")).toBeVisible();
  await thought.click();
  await expect(thought).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator('[data-slot="oc-reasoning"] [data-slot="oc-motion-accordion"]').last()).toHaveCSS("height", "0px");
  await expect(page.getByText("Take the express.")).toBeVisible();
  await button("binary On").click();
  await expect(properties.getByRole("combobox", { name: "Response length" })).toBeEnabled();
  await properties.getByRole("combobox", { name: "Thinking", exact: true }).selectOption({ label: "Off" });
  await page.keyboard.press("Escape");
  await input.fill("When?");
  await button("Send").click();
  const request = page.locator("body");
  await expect(request).toHaveAttribute("data-request", /"reasoning_effort":"off"/);
  await expect(request).toHaveAttribute("data-request", /Take the express/);
  await expect(request).not.toHaveAttribute("data-request", /Checking schedules/);
  await expect(page.getByText("At noon.")).toBeVisible();
  await expect(page.locator('[data-slot="oc-reasoning"]')).toHaveCount(1);
});

test("Gemma sends a thinking flag instead of an effort level in both reply modes", async ({ page }) => {
  const id = "google/gemma-4-e4b";
  await page.route("**/api/models", request => request.fulfill({ json: { data: [
    { id, reasoning: { allowed_options: ["off", "on"], default: "on" } },
  ] } }));
  await page.route("**/api/chat", request => request.fulfill((request.request().postDataJSON() as { stream: boolean }).stream
    ? completion("First answer") : { json: { choices: [{ message: { content: "Second answer" } }] } }));
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Standalone").click();
  await button("Travel guide On").click();
  await page.getByRole("option", { name: /gemma-4-e4b/ }).click();
  for (const thinking of [true, false]) {
    if (!thinking) {
      await button("Streaming").click();
      await button("gemma-4-e4b On").click();
      await page.getByRole("combobox", { name: "Thinking", exact: true }).selectOption({ label: "Off" });
      await page.keyboard.press("Escape");
    }
    await page.getByLabel("Message", { exact: true }).fill("Hi");
    const posted = page.waitForRequest("**/api/chat");
    await button("Send").click();
    const body = (await posted).postDataJSON() as { messages: unknown[] };
    expect(body).toMatchObject({ model: id, thinking, stream: thinking });
    expect(body).not.toHaveProperty("reasoning_effort");
    expect(body.messages).not.toContainEqual(expect.objectContaining({ role: "system" }));
    await expect(page.getByText(thinking ? "First answer" : "Second answer")).toBeVisible();
  }
});

test("an interrupted reasoning stream ends the indicator and offers recovery", async ({ page }) => {
  await page.route("**/api/models", request => request.fulfill({ json: { data: [
    { id: "local/interrupted", reasoning: { allowed_options: ["on"], default: "on" } },
  ] } }));
  await page.route("**/api/chat", request => request.fulfill({
    contentType: "text/event-stream", body: 'data: {"choices":[{"delta":{"reasoning_content":"Checking."}}]}\n\n',
  }));
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Standalone").click();
  await button("Travel guide On").click();
  await page.getByRole("option", { name: /local\/interrupted/ }).click();
  await page.getByLabel("Message", { exact: true }).fill("Which train?");
  await button("Send").click();
  await expect(page.getByRole("alert").filter({ hasText: "The response was interrupted." })).toBeVisible();
  await expect(button("Thinking…")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Thought for/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Regenerate/ })).toBeEnabled();
});

test("inline picker refreshes endpoint models without sending the draft and routes the next turn", async ({ page }) => {
  let loads = 0;
  const id = "local/research-model-with-a-long-name-9b";
  await page.route("**/api/models", async route => {
    loads++;
    await route.fulfill({ json: { defaultModel: "guide", data: [{ id: "guide" },
      { id: loads > 1 ? id : "old", reasoning: { allowed_options: ["low", "medium", "high"] } }] } });
  });
  await page.route("**/api/chat", async route => {
    const body: unknown = route.request().postDataJSON();
    await route.fulfill(completion("Using " + String(body && typeof body === "object" && "model" in body && body.model)));
  });
  await page.goto(route);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Message", { exact: true }).fill("Next train?");
  await button("Travel guide On").click();
  const menu = page.getByRole("dialog", { name: "Model for this chat" });
  await expect(menu.getByRole("option", { name: /Travel guide/ })).toContainText("Default");
  await button("Refresh models").click();
  const search = menu.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("research");
  await expect(menu.getByRole("listbox").getByRole("option")).toContainText(id);
  await search.press("Enter");
  await expect(menu).toBeHidden();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("Next train?");
  const trigger = button("research-model-with-a-long-name-9b");
  await trigger.click();
  await menu.getByRole("combobox", { name: "Thinking level" }).selectOption({ label: "High" });
  await menu.getByRole("combobox", { name: "Response length" }).selectOption({ label: "Short" });
  // Measure the loaded options once the popover has finished fading in.
  await expect(menu.getByRole("listbox")).toBeVisible();
  await expect(menu.locator(":scope > div:has([data-slot=oc-model-properties])")).toHaveCSS("opacity", "1");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  const configured = button("research-model-with-a-long-name-9b High");
  const send = button("Send");
  const center = (element: typeof send) => element.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return rect.y + rect.height / 2;
  });
  expect(Math.abs(await center(configured) - await center(send))).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const posted = page.waitForRequest("**/api/chat");
  await send.click();
  expect((await posted).postDataJSON()).toMatchObject({ model: id, reasoning_effort: "high", max_tokens: 256 });
  await expect(page.getByText("Using " + id)).toBeVisible();
  expect(loads).toBe(3);
});

test("a measured 500-message conversation follows the latest reply and allows reading older turns", async ({ page }) => {
  await page.goto(route);
  await page.getByRole("button", { name: "500 messages" }).click();
  const viewport = page.getByRole("region", { name: "Messages" });
  const latest = viewport.getByText(/^Message 500 ·/);
  await expect(latest).toBeInViewport();
  await expect.poll(() => viewport.getByRole("article").count()).toBeLessThan(24);
  await viewport.focus();
  await viewport.press("Home");
  await expect(viewport.getByText(/^Message 1 ·/)).toBeInViewport();
  await expect(latest).toHaveCount(0);
  const jump = page.getByRole("button", { name: "Jump to latest" });
  await expect(jump).toHaveText("");
  await expect(jump.locator("svg")).toBeVisible();
  await expect.poll(() => jump.evaluate(el => el.clientWidth === el.clientHeight)).toBe(true);
  await page.getByRole("button", { name: "Jump label" }).click();
  await expect(jump).toHaveText("Jump to latest");
  await jump.press("Enter");
  await expect(viewport).toBeFocused();
  await expect(latest).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
