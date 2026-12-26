import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { expect, test } from "vitest";
import { OmniChat, useOmniChat, type OmniChatRuntime } from "../../../src";
import { createMemorySessionAdapter, type TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

/** Creates one surface for each name in the prompt, so "a b" shows two. */
const transport: TransportAdapter = {
  protocol: "custom",
  async *send({ messages }) {
    const prompt = messages.at(-1)?.content;
    for (const surfaceId of typeof prompt === "string" ? prompt.split(" ") : []) {
      yield { type: "a2ui", payload: { version: "1.0", createSurface: { surfaceId, components: [
        { id: "root", component: "TextField", label: "Field " + surfaceId, value: { "@path": "/value" } },
      ] } } };
    }
    yield await Promise.resolve({ type: "run-finished" as const });
  },
};

let runtime: OmniChatRuntime;
function Header() {
  const current = useOmniChat();
  useLayoutEffect(() => { runtime = current; }, [current]);
  return null;
}

async function send(text: string) {
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByRole("tab", { name: text.split(" ").at(-1) ?? "" });
  // The tab shows before the reply ends, and "Send" is only back after it.
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Stop" })).toBeNull(); });
}

const selected = () => screen.getByRole("tab", { selected: true }).textContent;
const chat = <OmniChat transport={transport} a2uiCanvasMode="tabs" components={{ ChatHeader: Header }} />;

test("each new surface opens its tab, and a picked tab stays until another arrives", async () => {
  render(chat);
  await send("one two");
  await waitFor(() => { expect(selected()).toBe("two"); });
  fireEvent.click(screen.getByRole("tab", { name: "one" }));
  fireEvent.change(screen.getByLabelText("Field one"), { target: { value: "Alex" } });
  expect(selected()).toBe("one");
  await send("three");
  await waitFor(() => { expect(selected()).toBe("three"); });
  fireEvent.click(screen.getByRole("tab", { name: "one" }));
  expect(screen.getByDisplayValue("Alex")).toBe(screen.getByLabelText("Field one"));
});

test("removing a surface keeps the picked tab, or falls back to the newest", async () => {
  render(chat);
  await send("one two three");
  fireEvent.click(screen.getByRole("tab", { name: "one" }));
  const remove = (surfaceId: string) => {
    act(() => { runtime.processor.process({ version: "1.0", deleteSurface: { surfaceId } }); });
  };
  remove("three");
  expect(selected()).toBe("one");
  remove("one");
  expect(selected()).toBe("two");
});

test("a reopened chat shows its newest surface", async () => {
  const storage = createMemorySessionAdapter();
  render(<OmniChat transport={transport} a2uiCanvasMode="tabs" sessionStorage={storage} />);
  await send("one two");
  await waitFor(() => { expect(screen.getByRole("button", { name: "New chat" })).toHaveProperty("disabled", false); });
  fireEvent.click(screen.getByRole("button", { name: "New chat" }));
  await waitFor(() => { expect(screen.queryByRole("tab")).toBeNull(); });
  fireEvent.click(screen.getByRole("button", { name: "one two" }));
  await waitFor(() => { expect(selected()).toBe("two"); });
});

test("keyboard focus moves to the new tab when its surface replaces the focused one", async () => {
  render(chat);
  await send("one");
  screen.getByLabelText("Field one").focus();
  await send("two");
  await waitFor(() => { expect(document.activeElement).toBe(screen.getByRole("tab", { name: "two" })); });
  // Focus elsewhere stays where it is.
  screen.getByLabelText("Message").focus();
  await send("three");
  await waitFor(() => { expect(selected()).toBe("three"); });
  expect(document.activeElement).toBe(screen.getByLabelText("Message"));
});
