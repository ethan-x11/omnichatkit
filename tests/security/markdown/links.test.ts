// @vitest-environment jsdom
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, test } from "vitest";
import { MarkdownView } from "../../../src/ui";

async function render(source: string) {
  const stream = await renderToReadableStream(createElement(MarkdownView, { children: source }));
  await stream.allReady;
  return new DOMParser().parseFromString(await new Response(stream).text(), "text/html").body;
}

test("raw HTML, event attributes and embedded content never reach the DOM", async () => {
  const fragment = await render([
    "<script>alert(1)</script>",
    '<img src="x" onerror="alert(1)">',
    "<svg onload=alert(1)></svg>",
    '<iframe srcdoc="test"></iframe>',
    '<a href="https://example.org">raw</a>',
    "**Safe text** and `<script>example</script>`",
  ].join("\n\n"));
  expect(fragment.querySelector("script,img,svg,iframe,a,[onload],[onerror]")).toBeNull();
  expect(fragment.querySelector("strong")?.textContent).toBe("Safe text");
  expect(fragment.querySelector("code")?.textContent).toBe("<script>example</script>");
});

test.each([
  "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java&#x73;cript:alert(1)", "javascript&#58;alert(1)",
  "java&#9;script:alert(1)", "javascript%3Aalert", "vbscript:msgbox(1)", "data:text/html,hello",
  "file:///etc/example", "blob:local", "ftp://example.org", "//example.org", "/relative", "#fragment",
])("unapproved destination %s leaves only the label", async url => {
  const fragment = await render("[Read me](" + url + ")");
  expect(fragment.textContent).toContain("Read me");
  expect(fragment.querySelector("a,[href],[src]")).toBeNull();
});

test("inline, reference and GFM links pass through the same URL policy", async () => {
  const fragment = await render([
    "[docs](HTTPS://example.org/docs)", "[other][ref]", "http://example.net", "<staff@example.org>",
    "[ref]: javascript:alert(1)",
  ].join("\n\n"));
  const anchors = Array.from(fragment.querySelectorAll("a"));
  expect(anchors.map(a => a.getAttribute("href")?.toLowerCase())).toEqual([
    "https://example.org/docs", "http://example.net", "mailto:staff@example.org",
  ]);
  for (const anchor of anchors) expect(anchor.rel).toBe("noopener noreferrer");
});

test("blocked images remain readable without making resource requests", async () => {
  const fragment = await render("![map](data:image/svg+xml,bad) ![mail](mailto:user@example.com) ![safe](https://example.org/map.png)");
  expect(fragment.textContent).toContain("map");
  expect(Array.from(fragment.querySelectorAll("img"), img => img.src)).toEqual(["https://example.org/map.png"]);
});
