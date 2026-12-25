import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { A2UICanvas, ChatManager, OmniChat, OmniChatProvider, useA2UISurfaces, useOmniChat } from "../../../src";
import { createOmniChatStore, type TransportAdapter } from "../../../src/core";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();

/** Every prompt answers with one card named after it. */
const transport: TransportAdapter = { protocol: "custom", async *send({ messages }) {
  const surfaceId = messages.at(-1)?.content as string;
  yield { type: "text-delta", partId: "answer", delta: "Here you go" };
  yield { type: "a2ui", payload: { version: "1.0", createSurface: { surfaceId,
    components: [{ id: "root", component: "Text", text: "Body of " + surfaceId }] } } };
  yield await Promise.resolve({ type: "run-finished" as const });
} };

function Canvas() {
  const { processor } = useOmniChat();
  const surfaces = useA2UISurfaces();
  return <section aria-label="Mine"><output>{surfaces.map(item => item.surfaceId + "=" + item.title).join()}</output>
    <A2UICanvas mode="tabs" processor={processor} surfaces={surfaces} /></section>;
}

async function ask(prompt: string) {
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: prompt } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => { expect(screen.queryByRole("button", { name: "Stop" })).toBeNull(); });
}

test("surfaces appear once with showSurfaces off, and the hook follows the open chat", async () => {
  const store = createOmniChatStore({ instanceId: "surfaces" });
  render(<OmniChatProvider store={store} config={{ transport }}><ChatManager showSurfaces={false} /><Canvas /></OmniChatProvider>);
  await ask("map");
  await ask("seats");
  expect(await screen.findByText("map=map,seats=seats")).toBeTruthy();
  expect(screen.getAllByText("Body of map")).toHaveLength(1);
  expect(screen.getByRole("region", { name: "Mine" }).contains(screen.getByText("Body of map"))).toBe(true);
  const first = store.getState().activeSessionId;
  act(() => { store.dispatch({ type: "session/select", sessionId: null }); });
  expect(screen.queryByText("Body of map")).toBeNull();
  await ask("hotel");
  expect(screen.getByText("hotel=hotel")).toBeTruthy();
  act(() => { store.dispatch({ type: "session/select", sessionId: first }); });
  expect(screen.getByText("map=map,seats=seats")).toBeTruthy();
});

test("surfaces stay in the conversation by default, and OmniChat can leave them out", async () => {
  const view = render(<OmniChatProvider config={{ transport }}><ChatManager /></OmniChatProvider>);
  await ask("map");
  expect(await screen.findByText("Body of map")).toBeTruthy();
  view.unmount();
  render(<OmniChat transport={transport} showSurfaces={false} />);
  await ask("map");
  expect(await screen.findByText("Here you go")).toBeTruthy();
  expect(screen.queryByText("Body of map")).toBeNull();
});
