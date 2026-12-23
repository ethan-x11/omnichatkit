import { cleanup, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { MarkdownView } from "../../../src/ui";

const parsed = vi.hoisted(() => vi.fn<(source: string) => void>());
vi.mock("react-markdown", async importOriginal => {
  const { default: Markdown } = await importOriginal<typeof import("react-markdown")>();
  return { default: (props: Parameters<typeof Markdown>[0]) => {
    parsed(props.children ?? "");
    return <Markdown {...props} />;
  } };
});

afterEach(() => {
  cleanup();
  parsed.mockClear();
});

test("renders GFM tables, task lists and strikethrough with a native ref", async () => {
  const ref = createRef<HTMLDivElement>();
  const source = "| City | Time |\n| --- | --- |\n| Kyoto | 11:08 |\n\n- [x] ~~Old~~";
  const { container } = render(<MarkdownView ref={ref} className="host">{source}</MarkdownView>);
  await screen.findByRole("table", {}, { timeout: 4000 });
  expect(ref.current?.dataset.slot).toBe("oc-markdown-view");
  expect(ref.current?.className).toContain("host");
  expect(screen.getByRole<HTMLInputElement>("checkbox").disabled).toBe(true);
  expect(container.querySelector("del")?.textContent).toBe("Old");
});

test("streaming appends parse only the active paragraph and reset correctly on edits", async () => {
  const view = (text: string) => <MarkdownView streaming>{text}</MarkdownView>;
  const { rerender } = render(view("**First**\n\nSec"));
  const first = await screen.findByText("First");
  parsed.mockClear();
  rerender(view("**First**\n\nSecond"));
  expect(parsed.mock.calls).toEqual([["Second"]]);
  expect(screen.getByText("First")).toBe(first);
  rerender(view("**First**\n\nSecond\n\n"));
  rerender(view("**First**\n\nSecond\n\nThird"));
  expect(parsed.mock.calls).toEqual([["Second"], ["Third"]]);
  rerender(view("**Edited**"));
  expect(screen.queryByText("First")).toBeNull();
  expect(screen.getByText("Edited")).toBeTruthy();
});

test("blank lines in fenced code and loose lists stay inside their blocks", async () => {
  const source = "~~~js\nconst a = 1;\n\n**not bold**\n~~~\n\n- One\n\n- Two\n\nEnd";
  const { container } = render(<MarkdownView streaming>{source}</MarkdownView>);
  await screen.findByText("End");
  expect(container.querySelector("code")?.textContent).toContain("\n\n**not bold**");
  expect(container.querySelector("strong")).toBeNull();
  expect(screen.getAllByRole("list")).toHaveLength(1);
});

test("finishing a stream resolves references across paragraphs", async () => {
  const source = "[Trip][guide]\n\n[guide]: https://example.org";
  const { rerender } = render(<MarkdownView streaming>{source}</MarkdownView>);
  await screen.findByText(/Trip/);
  rerender(<MarkdownView>{source}</MarkdownView>);
  expect(screen.getByRole("link").getAttribute("href")).toBe("https://example.org");
});
