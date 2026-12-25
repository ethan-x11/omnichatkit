import { renderToStaticMarkup as html } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { AudioPlayer, Icon, Image, Text, Video, type IconName, type ImageProps } from "../../../../src/a2ui/catalog-basic";

test("server text keeps inline markup inert and limits heading levels", () => {
  const source = "# One\n## Two\n### Three\n#### Four\n##### Five\n###### Six\n\n**bold** *em* ~~old~~ `code` <script>unsafe</script>";
  const result = html(<Text text={source} variant="caption" />);
  for (let i = 1; i <= 5; i++) expect(result).toContain("<h" + String(i) + ">");
  expect(result).not.toContain("<h6>");
  expect(result).toContain("<br/>");
  expect(result).toContain("<strong>bold</strong> <em>em</em> <del>old</del> <code>code</code>");
  expect(result).toContain("&lt;script&gt;");
  expect(html(<Text text="Body" />)).toContain('data-variant="body"');
});

test("only known glyphs are rendered server-side", () => {
  expect(html(<Icon name="call" />)).toContain('aria-hidden="true"');
  expect(html(<Icon name="calendarToday" {...{ "@accessibility": { label: "Date" } }} />)).toContain('aria-label="Date"');
  expect(html(<Icon name={"constructor" as IconName} />)).toBe("");
  expect(html(<Icon name={{ svgPath: "M0 0L24 24Z" }} />)).toContain('d="M0 0L24 24Z"');
  expect(html(<Icon name={{ svgPath: '<script>alert(1)</script>' }} />)).toBe("");
});

test("server HTML enforces the host policy after trimming and before any preload", () => {
  const urlPolicy = vi.fn((url: string) => url.startsWith("/allowed"));
  const blocked = { url: " https://example.org/blocked ", urlPolicy };
  expect(html(<><Image {...blocked} /><Video {...blocked} /><AudioPlayer {...blocked} /></>)).toBe("");
  expect(urlPolicy).toHaveBeenCalledWith("https://example.org/blocked");
  expect(html(<Image url="javascript:x" urlPolicy={urlPolicy} />)).toBe("");
  expect(urlPolicy).toHaveBeenCalledTimes(3);
  const props = { url: "/allowed", urlPolicy };
  expect(html(<Video {...props} posterUrl="/blocked" />)).not.toContain("/blocked");
  expect(html(<Video {...props} posterUrl="/allowed.png" captions={{ url: "/allowed.vtt", label: "English", language: "en" }} />))
    .toContain('src="/allowed.vtt"');
  expect(html(<AudioPlayer {...props} description="Chime" />)).toContain('aria-label="Chime"');
  expect(html(<Image url="data:image/svg+xml,example" />)).toBe("");
  expect(html(<Image url="data:image/svg+xml,example" allowSvg />)).toContain('alt=""');
});

test("image sizes, object fit and accessible fallbacks survive server rendering", () => {
  const variants: NonNullable<ImageProps["variant"]>[] = ["icon", "avatar", "smallFeature", "mediumFeature", "largeFeature", "header"];
  for (const variant of variants) {
    const image = html(<Image variant={variant} url="/cover.jpg" fit="scaleDown" description="Sunrise" />);
    expect(image).toContain('data-fit="scaleDown"');
    expect(image).toContain(`data-variant="${variant}"`);
    expect(image).toContain('alt="Sunrise"');
    expect(image).toContain("oc-skeleton");
  }
  const image = html(<Image url="/cover.jpg" description="Sunrise" {...{ "@accessibility": { label: "Dawn" } }} />);
  expect(image).toContain('alt="Dawn"');
  expect(image).toContain('data-fit="fill"');
});
