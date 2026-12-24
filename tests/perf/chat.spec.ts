import { expect, test } from "@playwright/test";

test("500 dynamic messages mount only the viewport and eight extra rows", async ({ page }) => {
  await page.goto("/?history");
  const viewport = page.getByRole("region", { name: "Messages" });
  await expect(viewport.getByText(/^Train 500 departs/)).toBeInViewport();
  for (const fraction of [1, 0, 0.5, 0.25, 0.75, 1]) {
    const sample = await viewport.evaluate(async (el, position) => {
      el.scrollTop = (el.scrollHeight - el.clientHeight) * position;
      // Let ResizeObserver measure wrapped Markdown and the virtualizer settle.
      for (let n = 0; n < 5; n++) await new Promise(requestAnimationFrame);
      const box = el.getBoundingClientRect();
      const rows = Array.from(el.querySelectorAll("[data-index]"));
      const visible = rows.filter(row => {
        const rect = row.getBoundingClientRect();
        return rect.bottom > box.top && rect.top < box.bottom;
      });
      return {
        mounted: el.querySelectorAll("article").length,
        visible: visible.length,
        first: Number(visible[0]?.getAttribute("data-index")),
        last: Number(visible.at(-1)?.getAttribute("data-index")),
      };
    }, fraction);
    console.log("History", fraction, sample);
    expect(sample.visible).toBeGreaterThan(0);
    expect(sample.mounted).toBeGreaterThanOrEqual(sample.visible);
    expect(sample.mounted).toBeLessThanOrEqual(sample.visible + 8);
    if (fraction === 0) expect(sample.first).toBe(0);
    else if (fraction === 1) expect(sample.last).toBe(499);
    else expect(Math.abs(sample.first - fraction * 500)).toBeLessThan(50);
  }
});

test("sustains 60 fps with 100 streamed Markdown deltas per second", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Central", { exact: true })).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("Next trains?");
  await page.evaluate(() => {
    // A task queued inside RAF runs after the rendering step. Measure elapsed
    // work separately from the display's 16.67 ms refresh interval.
    const channel = new MessageChannel();
    const articles = document.getElementsByTagName("article");
    let previousLength = 0;
    channel.port1.onmessage = ({ data }: MessageEvent<number>) => {
      performance.measure("frame-work", { start: data });
    };
    function sample(timestamp: number) {
      if (performance.getEntriesByName("stream-end").length) {
        channel.port1.close();
        channel.port2.close();
        return;
      }
      if (performance.getEntriesByName("stream-start").length) {
        channel.port2.postMessage(performance.now());
        performance.mark("frame", { startTime: timestamp });
        const length = articles[articles.length - 1]?.textContent.length ?? 0;
        if (length !== previousLength) performance.mark("reply-change");
        previousLength = length;
      }
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const reply = page.getByRole("article", { name: "Assistant" }).last();
  await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(reply.locator("p strong")).toHaveCount(25);
  await expect(reply.locator("p")).toHaveText(Array<string>(25).fill("Train " + "next ".repeat(18) + "arrives."));
  const result = await page.evaluate(() => {
    const duration = performance.measure("stream", "stream-start", "stream-end").duration;
    const frames = performance.getEntriesByName("frame").map(item => item.startTime);
    const work = performance.getEntriesByName("frame-work").map(item => item.duration).sort((a, b) => a - b);
    const first = frames[0];
    const last = frames.at(-1);
    if (first === undefined || last === undefined || first >= last) throw new Error("Missing animation frames");
    return {
      tokensPerSecond: 500 * 1000 / duration,
      fps: (frames.length - 1) * 1000 / (last - first),
      updates: performance.getEntriesByName("reply-change").length,
      samples: work.length, p95: work[Math.floor(work.length * 0.95)], max: work.at(-1),
    };
  });
  console.log("Stream", result);
  expect(Math.round(result.tokensPerSecond)).toBe(100);
  expect(Math.round(result.fps)).toBeGreaterThanOrEqual(60);
  expect(result.samples).toBeGreaterThanOrEqual(295);
  expect(result.updates).toBeGreaterThanOrEqual(result.samples * 0.9);
  expect(result.max).toBeLessThan(16.6);
});
