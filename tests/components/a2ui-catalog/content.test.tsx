import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AudioPlayer, Icon, Image, Text, Video, type IconName } from "../../../src/a2ui/catalog-basic";
import basic from "../../../src/a2ui/schemas/v1_0/basic_catalog.json";

afterEach(cleanup);

test("Text renders sanitized Markdown and only the two v1.0 variants", async () => {
  const { container, rerender } = render(<Text text={"## Arrivals\n\n**Today** [click](javascript:alert(1)) <img src=x onerror=alert(1)>"} />);
  await screen.findByRole("heading", { level: 2, name: "Arrivals" }, { timeout: 4000 });
  expect(container.querySelector("strong")?.textContent).toBe("Today");
  expect(container.querySelector("a,img")).toBeNull();
  expect(container.querySelector('[data-variant="body"]')).toBeTruthy();
  rerender(<Text variant="caption" text="Gate 11" />);
  expect((await screen.findByText("Gate 11")).closest('[data-variant="caption"]')).toBeTruthy();
  // @ts-expect-error Legacy heading variants are not part of v1.0.
  rerender(<Text variant="h1" text="Arrival" />);
  expect((await screen.findByText("Arrival")).closest('[data-variant="body"]')).toBeTruthy();
  expect(screen.queryByRole("heading")).toBeNull();
});

test("Basic Text never enables Markdown images, links or HTML, even for HTTPS targets", async () => {
  const { container } = render(<Text text={"##### Details\n[read](https://example.org) ![map](https://example.org/map.png) <b>raw</b>"} />);
  await screen.findByRole("heading", { level: 5 });
  expect(container.querySelector("a,img,b")).toBeNull();
});

test("Image reserves space, fades in and resets for each URL including failed loads", () => {
  const { container, rerender } = render(<Image url=" /trip.jpg " fit="scaleDown" variant="avatar" {...{ "@accessibility": { label: "Trip" } }} />);
  const skeleton = () => container.querySelector('[data-slot="oc-skeleton"]');
  const img = screen.getByRole("img", { name: "Trip" });
  expect(img.getAttribute("src")).toBe("/trip.jpg");
  const frame = () => container.querySelector<HTMLElement>('[data-a2ui="Image"]')?.dataset;
  expect(img.dataset.fit).toBe("scaleDown");
  expect(frame()).toMatchObject({ variant: "avatar", state: "loading" });
  expect(skeleton()).toBeTruthy();
  fireEvent.load(img);
  expect(skeleton()).toBeNull();
  expect(frame()?.state).toBe("ready");
  rerender(<Image url="/other.jpg" />);
  const other = screen.getByAltText("");
  expect(other.dataset.fit).toBe("fill");
  expect(frame()).toMatchObject({ variant: "mediumFeature", state: "loading" });
  expect(skeleton()).toBeTruthy();
  fireEvent.error(other);
  expect(skeleton()).toBeNull();
  expect(container.querySelector("img")).toBeNull();
  rerender(<Image url="/retry.jpg" fit="cover" />);
  expect(screen.getByAltText("").dataset.fit).toBe("cover");
});

test.each([0, 768])("hydration detects an already completed image with natural width %i", width => {
  const complete = vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
  const naturalWidth = vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(width);
  try {
    const { container } = render(<Image url="/cached.png" />);
    expect(container.querySelector('[data-slot="oc-skeleton"]')).toBeNull();
    expect(container.querySelector<HTMLElement>('[data-a2ui="Image"]')?.dataset.state).toBe(width ? "ready" : undefined);
  } finally {
    complete.mockRestore();
    naturalWidth.mockRestore();
  }
});

test("Icon covers the entire vendored enum, preserves literal call and only exposes labeled icons", () => {
  const { container, rerender } = render(<Icon name="call" />);
  expect(container.querySelector("svg.lucide-phone")?.getAttribute("aria-hidden")).toBe("true");
  const names = basic.components.Icon.properties.name.oneOf[0]?.enum ?? [];
  expect(names).toContain("call");
  for (const name of names) {
    rerender(<Icon name={name as IconName} {...{ "@accessibility": { label: name } }} />);
    expect(screen.getByRole("img", { name }).tagName).toBe("svg");
  }
  for (const name of ["@call", "constructor", "toString", "__proto__", "unknown"]) {
    rerender(<Icon name={name as IconName} />);
    expect(container.childElementCount).toBe(0);
  }
});

test("Video and AudioPlayer keep native controls, accessible names and independent poster and track guards", () => {
  const { container, rerender } = render(<>
    <Video url=" /trip.webm " posterUrl=" javascript:alert(1)" captions={{ url: "/trip.vtt", language: "en", label: "English" }}
      {...{ "@accessibility": { label: "Flight" } }} />
    <AudioPlayer url="/gate.wav" {...{ "@accessibility": { label: "Announcement" } }} />
  </>);
  const video = screen.getByLabelText<HTMLVideoElement>("Flight");
  const audio = screen.getByLabelText<HTMLAudioElement>("Announcement");
  for (const player of [video, audio]) {
    expect(player.controls).toBe(true);
    expect(player.autoplay).toBe(false);
  }
  expect(video.getAttribute("src")).toBe("/trip.webm");
  expect(video.hasAttribute("poster")).toBe(false);
  expect(video.querySelector('track[kind="captions"][srclang="en"]')?.getAttribute("src")).toBe("/trip.vtt");
  rerender(<AudioPlayer url="/gate.wav" description="Boarding call" />);
  expect(screen.getByText("Boarding call").dataset.slot).toBe("oc-audio-title");
  expect(screen.getByLabelText("Boarding call").tagName).toBe("AUDIO");
  rerender(<Video url="/trip.webm" posterUrl=" /gate.jpg " captions={{ url: "file:///bad", language: "en", label: "English" }} />);
  expect(container.querySelector("video")?.getAttribute("poster")).toBe("/gate.jpg");
  expect(container.querySelector("track")).toBeNull();
});

test("blocked primary URLs leave no media nodes or pending skeleton", () => {
  for (const url of ["", "file:///media", " javascript:alert(1)", "//remote", "blob:example", "data:image/svg+xml,<svg/>"]) {
    const view = render(<><Image url={url} /><Video url={url} posterUrl="/ok" /><AudioPlayer url={url} /></>);
    expect(view.container.childElementCount).toBe(0);
    view.unmount();
  }
});
