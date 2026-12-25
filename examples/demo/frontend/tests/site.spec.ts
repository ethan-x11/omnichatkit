import { expect, test } from "@playwright/test";
import examples from "../generated/examples.json";
import guides from "../generated/guides.json";

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", route => route.fulfill({ status: 204 }));
  page.on("pageerror", error => { throw error });
});

for (const width of [375, 768, 1440]) test("responsive site at " + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 });
  for (const path of ["/", "/docs", "/docs/01-getting-started", "/explorer", "/demo"]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("navigation, theme and API lookup", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Toggle theme").click();
  await expect(page.locator(".site")).toHaveAttribute("data-theme", "light");
  await page.getByRole("link", { name: "Explore package" }).click();
  await page.getByRole("searchbox").fill("createAGUIAdapter");
  await page.locator(".directory").getByText("createAGUIAdapter").click();
  await expect(page.locator(".reference:visible > h2")).toHaveText("createAGUIAdapter");
  await expect(page.locator(".reference:visible pre").first()).toContainText("omnichatkit/adapters/ag-ui");
});

for (const start of ["/explorer/examples/interactive-button", "/docs/09-troubleshooting"]) test("choosing from the side list keeps its place at " + start, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.goto(start);
  const list = page.locator(".directory:not(.toc):visible"), place = () => list.evaluate(element => element.scrollTop);
  // Take a link that is already in view, so that clicking it does not scroll the list.
  const next = await list.evaluate(element => {
    element.scrollTop = 200;
    const { top, height } = element.getBoundingClientRect();
    return [...element.querySelectorAll("a:not([aria-current])")].find(link => link.getBoundingClientRect().top > top + height / 2)!.getAttribute("href")!;
  });
  expect(await place()).toBe(200);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 3));
  await list.locator(`a[href="${next}"]`).click();
  await expect(page).toHaveURL(next);
  await expect(list.locator("[aria-current]")).toHaveAttribute("href", next);
  expect(await place()).toBe(200);
  // The new page still starts at its top, clear of the sticky header.
  const title = page.locator(".reference:visible > h2, .prose:visible h1").first();
  await expect(title).toBeInViewport({ ratio: 1 });
  expect((await title.boundingBox())!.y).toBeGreaterThan(78);
});

test("a search in the side list stays while its results are opened", async ({ page }) => {
  await page.goto("/explorer");
  for (const [path, text, results] of [["/explorer", "card", ["Stats Card", "Task Card"]], ["/docs", "theme", ["Troubleshooting", "Motion"]]] as const) {
    await page.goto(path);
    const search = page.getByRole("searchbox");
    await search.fill(text);
    for (const name of results) {
      await page.locator(".directory:not(.toc):visible").getByRole("link", { name }).first().click();
      await expect(page.locator(".directory [aria-current]:visible")).toContainText(name);
      await expect(search).toHaveValue(text);
    }
  }
});

test("a guide answers a click at once, and a link to one of its sections still lands there", async ({ page }) => {
  // Hold the guide back, as a slow connection would.
  let release = () => { };
  const held = new Promise<void>(resolve => { release = resolve });
  await page.goto("/docs/09-troubleshooting");
  await page.waitForLoadState("networkidle");
  await page.route(url => url.pathname.startsWith("/docs/") && url.searchParams.has("_rsc"), async route => { await held; await route.continue() });
  await page.getByRole("button", { name: "Tips and guide search" }).click();
  await page.getByRole("searchbox", { name: "What are you looking for?" }).fill("save chat history");
  await page.locator('.companion-note a[href="/docs/03-sessions-and-models#save-sessions"]').click();
  await expect(page.locator(".waiting:visible")).toContainText("Loading guide");
  await expect(page.locator(".directory [aria-current]:visible")).toHaveText("Sessions, models and input");
  release();
  await expect(page.locator(".prose:visible h1")).toHaveText("Sessions, models and input");
  await expect(page.locator(".waiting")).toHaveCount(0);
  // Level with the site's sticky header.
  await expect.poll(async () => Math.round((await page.locator("#save-sessions:visible").boundingBox())!.y)).toBe(104);
});

test("reload cycles the site accent while navigation and theme changes preserve it", async ({ page }) => {
  const root = page.locator("html");
  const site = page.locator(".site");
  await page.goto("/");
  await expect(root).toHaveAttribute("data-accent", "lime");
  await page.reload();
  await expect(root).toHaveAttribute("data-accent", "sky");
  await expect(page.locator("header .brand-mark path").first()).toHaveCSS("fill", "rgb(105, 220, 255)");
  await expect(page.locator(".ctas .primary")).toHaveCSS("background-color", "rgb(105, 220, 255)");
  await page.getByLabel("Toggle theme").click();
  await expect(site).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".intro .hand")).toHaveCSS("color", "rgb(0, 100, 133)");
  await page.getByRole("link", { name: "Explore package" }).click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  await expect(root).toHaveAttribute("data-accent", "sky");
  await page.locator("header").getByRole("link", { name: "Demo" }).click();
  await page.getByRole("button", { name: "Layout Settings" }).click();
  const slider = page.getByRole("slider", { name: "Accent" });
  await expect(slider).toHaveValue("221");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("222");
  await expect(root).toHaveAttribute("data-accent", "sky");
  await page.goto("/docs");
  await expect(root).toHaveAttribute("data-accent", "sky");
  for (const name of ["coral", "lilac", "gold", "mint", "lime"]) {
    await page.reload();
    await expect(root).toHaveAttribute("data-accent", name);
    await expect(site).toHaveAttribute("data-theme", "light");
  }
});

test("unavailable browser storage still allows theme changes", async ({ page }) => {
  await page.addInitScript(() => {
    for (const key of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, key, { get() { throw new DOMException("Blocked", "SecurityError") } });
    }
  });
  await page.goto("/docs");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "lime");
  await page.getByLabel("Toggle theme").click();
  await expect(page.locator(".site")).toHaveAttribute("data-theme", "light");
});

test("guide navigation and anchors", async ({ page }) => {
  test.setTimeout(90000);
  for (const guide of guides) {
    await page.goto("/docs/" + guide.slug);
    await expect(page.locator(".prose h1")).toHaveText(guide.title);
    const missing = await page.locator(".prose a[href^='#']").evaluateAll(links => links
      .map(a => a.getAttribute("href")!.slice(1)).filter(id => !document.getElementById(decodeURIComponent(id))));
    expect.soft(missing, guide.slug).toEqual([]);
  }
});

test("all official examples and custom widgets render", async ({ page }) => {
  test.setTimeout(90000);
  expect(examples).toHaveLength(43);
  for (const slug of [...examples.map(e => e.slug), "analytics"]) {
    await page.goto("/explorer/examples/" + slug);
    await expect(page.locator(".preview [data-omnichat-root]")).toBeVisible();
    await expect(page.locator(".preview")).not.toContainText("Unable to render");
    await expect(page.locator(".reference pre")).toContainText('"version": "1.0"');
  }
});

test("button action and reset", async ({ page }) => {
  await page.goto("/explorer/examples/scaffold-interactive-button");
  await page.getByRole("button", { name: "Click Me" }).click();
  await expect(page.locator(".preview")).toContainText("Demo action completed");
  await page.getByText("Reset preview").click();
  await expect(page.getByRole("button", { name: "Click Me" })).toBeVisible();
});

test("hosted fallback supports chat, weather, dashboards and approvals", async ({ page }) => {
  await page.goto("/demo");
  if (!process.env.DEMO_URL) {
    await expect(page.locator(".notice")).toContainText("fork the repo and configure backend to test it in action");
    await expect(page.getByRole("button", { name: "Connect model" })).toBeVisible();
  }
  const chat = page.locator(".chat");
  const message = page.getByLabel("Message", { exact: true });
  await message.fill("tell me something unexpected");
  await message.press("Enter");
  await expect(chat).toContainText("Basic Catalog example.");
  await page.getByRole("button", { name: "Weather", exact: true }).click();
  await expect(chat).toContainText("Austin, TX");
  await expect(message).toHaveValue("");
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(chat.locator(".widget")).toHaveCount(4);
  await page.getByRole("button", { name: "Approval", exact: true }).click();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(chat).toContainText("Simulated reservation confirmed.");
  await page.getByRole("button", { name: "Layout Settings" }).click();
  await expect(page.locator(".inspector")).toContainText("updateComponents");
  await page.getByLabel("Clear conversations").click();
  await expect(chat).toContainText("What would you like to try?");
});

test("guided form validates and updates its own surface", async ({ page }) => {
  await page.goto("/demo?example=advanced-form-validator");
  const submit = page.getByRole("button", { name: "Submit Registration" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("Email Address").fill("demo@example.org");
  await page.getByLabel("Zip Code").fill("12345");
  await page.getByRole("checkbox").check();
  await submit.click();
  await expect(page.locator(".chat")).toContainText("Demo action completed");
});

test("paper receipt, checkout, and compact flight labels", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".hero")).not.toContainText("omnichatkit@");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.locator(".preview")).toContainText("In cart");
  await page.getByRole("button", { name: "Checkout" }).click();
  await expect(page.locator(".preview")).toContainText("Order confirmed");
  await page.getByRole("button", { name: "Flight status" }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  const city = page.locator(".preview").getByText("Vienna", { exact: true });
  await expect(city).toBeVisible();
  expect(await city.evaluate(e => e.getBoundingClientRect().height)).toBeLessThan(35);
});

test("pointer ink follows the cursor and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /pause motion/i })).toHaveCount(0);
  await expect.poll(() => page.locator(".ink-trail").evaluate(el => (el as HTMLCanvasElement).width)).toBeGreaterThan(300);
  await page.mouse.move(100, 220);
  await page.mouse.move(450, 260, { steps: 12 });
  const painted = () => page.locator(".ink-trail").evaluate(el => {
    const canvas = el as HTMLCanvasElement;
    return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some(Boolean);
  });
  await expect.poll(painted).toBeTruthy();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(painted).toBeFalsy();
});

test("headline rotates without shifting the fixed line", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const changing = page.locator(".rotating");
  const fixed = page.locator(".fixed-line");
  await expect(changing).toHaveText("Chat UI");
  await expect(fixed).toHaveText("for AI Agents");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("main")).toHaveCSS("transform", "none");
  const start = await fixed.boundingBox();
  await expect(changing).toHaveText("Session Management", { timeout: 6500 });
  expect((await fixed.boundingBox())?.y).toBe(start?.y);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(changing).toHaveText("Session Management");
});

test("theme ink spreads in both directions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Toggle theme" });
  for (const theme of ["light", "dark"]) {
    await toggle.click();
    await expect(page.locator(".ink-seam")).toHaveCount(1);
    await expect(page.locator(".site")).toHaveAttribute("data-theme", theme);
    await expect(page.locator(".ink-seam")).toHaveCount(0);
  }
});
