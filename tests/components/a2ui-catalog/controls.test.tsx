import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { A2UICanvas } from "../../../src";
import { A2UIMessageProcessor, CatalogRegistry, type A2UIRendererToAgentMessage } from "../../../src/a2ui";
import { basicCatalog, Button, CheckBox, ChoicePicker, DateTimeInput, Modal, Slider, TextField } from "../../../src/a2ui/catalog-basic";
import { mockTopLayer } from "../ui/top-layer";

mockTopLayer();
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

const path = (name: string) => ({ "@path": name });
const required = { condition: { "@call": "required", args: { value: path("/name") } }, message: "Enter a name" };
const event = { event: { name: "save", context: { name: path("/name") } } };

function setup() {
  const onMessage = vi.fn<(frame: A2UIRendererToAgentMessage) => void>();
  const processor = new A2UIMessageProcessor({ onMessage });
  const surfaceId = "trip";
  expect(processor.process({ version: "1.0", createSurface: {
    surfaceId, dataModel: { name: "", rows: [{ state: false }, { state: true }], meals: ["vegan"], fare: 15, date: "" },
    components: [{ id: "save", component: "Button", action: event, child: "label" }],
  } })).toBe(true);
  const model = processor.getSurface(surfaceId)?.model;
  if (!model) throw new Error("Missing surface");
  return { props: { processor, surfaceId }, model, onMessage };
}

test("text fields write strings immediately, validate against current state and reflect external changes", async () => {
  const { props, model } = setup();
  const base = { ...props, label: "Name", value: path("/name"), "@checks": [required] };
  const { rerender } = render(<TextField {...base} placeholder="Full name" />);
  const field = screen.getByPlaceholderText<HTMLInputElement>("Full name");
  expect((await screen.findByText("Enter a name")).id).toBe(field.getAttribute("aria-describedby"));
  expect(field.getAttribute("aria-invalid")).toBe("true");
  fireEvent.change(field, { target: { value: "Lin" } });
  expect(model.read("/name")).toBe("Lin");
  await waitFor(() => { expect(screen.queryByText("Enter a name")).toBeNull(); });
  act(() => { model.update({ path: "/name", value: "Taylor" }); });
  expect(field.value).toBe("Taylor");
  rerender(<TextField {...base} variant="longText" />);
  expect(screen.getByLabelText("Name").tagName).toBe("TEXTAREA");
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Two\nlines" } });
  expect(model.read("/name")).toBe("Two\nlines");
  rerender(<TextField {...base} variant="obscured" />);
  expect(screen.getByLabelText("Name").getAttribute("type")).toBe("password");
  rerender(<TextField {...base} variant="number" />);
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "23" } });
  expect(model.read("/name")).toBe("23");
});

test("CheckBox scopes relative paths and applies agent changes to the same item", () => {
  const { props, model } = setup();
  render(<CheckBox {...props} label="Enabled" template={{ path: "/rows", index: 1 }} value={path("state")} />);
  const input = screen.getByRole<HTMLInputElement>("checkbox", { name: "Enabled" });
  expect(input.checked).toBe(true);
  fireEvent.click(input);
  expect(model.read("/rows/1/state")).toBe(false);
  expect(model.read("/rows/0/state")).toBe(false);
  act(() => { model.update({ path: "/rows/1/state", value: "TRUE" }); });
  expect(input.checked).toBe(true);
});

test("choice filters retain hidden choices and prevent duplicate values", () => {
  const { props, model } = setup();
  const base = { ...props, label: "Meals", value: path("/meals"), options: [
    { value: "vegan", label: "Vegan" }, { value: "fish", label: "Fresh Fish" },
  ] };
  const { rerender } = render(<ChoicePicker {...base} variant="multipleSelection" displayStyle="chips" filterable />);
  const filter = screen.getByRole("searchbox");
  fireEvent.change(filter, { target: { value: "sH Fi" } });
  expect(screen.queryByText("Vegan")).toBeNull();
  const fish = screen.getByRole("button", { name: "Fresh Fish" });
  fireEvent.click(fish);
  expect(model.read("/meals")).toEqual(["vegan", "fish"]);
  expect(fish.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(fish);
  expect(model.read("/meals")).toEqual(["vegan"]);
  fireEvent.change(filter, { target: { value: "missing" } });
  expect(screen.getByText("No matches")).toBeTruthy();
  fireEvent.change(filter, { target: { value: "" } });
  rerender(<ChoicePicker {...base} variant="multipleSelection" />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Fresh Fish" }));
  expect(model.read("/meals")).toEqual(["vegan", "fish"]);
});

test.each(["checkbox", "chips"] as const)("a single choice shown as %s is a radio group that moves with arrow keys and cannot be cleared", async displayStyle => {
  const user = userEvent.setup();
  const { props, model } = setup();
  render(<ChoicePicker {...props} label="Meals" value={path("/meals")} displayStyle={displayStyle} options={[
    { value: "vegan", label: "Vegan" }, { value: "fish", label: "Fresh Fish" },
  ]} />);
  const group = screen.getByRole("radiogroup", { name: "Meals" });
  const [vegan, fish] = within(group).getAllByRole<HTMLInputElement>("radio");
  if (!vegan || !fish) throw new Error("Missing choices");
  expect([vegan.checked, fish.checked]).toEqual([true, false]);
  await user.click(screen.getByText("Vegan"));
  expect(model.read("/meals")).toEqual(["vegan"]);
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(fish);
  expect(model.read("/meals")).toEqual(["fish"]);
  // An agent can send several values. A radio group shows the first.
  act(() => { model.update({ path: "/meals", value: ["vegan", "fish"] }); });
  expect([vegan.checked, fish.checked]).toEqual([true, false]);
});

test("slider maps divisions to native step and stores numbers", () => {
  const { props, model } = setup();
  render(<Slider {...props} label="Fare" value={path("/fare")} min={10} max={30} steps={8} />);
  const input = screen.getByRole<HTMLInputElement>("slider", { name: "Fare" });
  expect(input.step).toBe("2.5");
  expect(input.getAttribute("aria-valuenow")).toBe("15");
  fireEvent.change(input, { target: { value: "17.5" } });
  expect(model.read("/fare")).toBe(17.5);
});

test.each([
  [true, false, "date", "2026-12-25"],
  [false, true, "time", "09:45"],
  [true, true, "datetime-local", "2026-12-25T09:45"],
] as const)("date %s and time %s round-trip ISO values", (enableDate, enableTime, type, value) => {
  const { props, model } = setup();
  render(<DateTimeInput {...props} label="Departure" value={path("/date")} enableDate={enableDate} enableTime={enableTime} min={value} />);
  const input = screen.getByLabelText<HTMLInputElement>("Departure");
  expect(input.type).toBe(type);
  expect(input.min).toBe(value);
  fireEvent.change(input, { target: { value } });
  expect(model.read("/date")).toBe(value);
  fireEvent.change(input, { target: { value: "" } });
  expect(model.read("/date")).toBe("");
});

test.each(["Asia/Kolkata", "America/New_York", "UTC"])("a date field and its formatted text agree in %s", async zone => {
  vi.stubEnv("TZ", zone);
  for (const [value, shown, edited] of [
    ["2025-07-15T19:00:00Z", "2025-07-15T19:00", "2025-07-16T20:15Z"],
    ["2025-07-15T19:00:00+05:30", "2025-07-15T19:00", "2025-07-16T20:15+05:30"],
    ["2025-07-15T19:00:00-0800", "2025-07-15T19:00", "2025-07-16T20:15-0800"],
    ["2026-03-08T02:30:00", "2026-03-08T02:30", "2025-07-16T20:15"],
    ["2025-12-15", "2025-12-15T00:00", "2025-07-16T20:15"],
  ] as const) {
    const processor = new A2UIMessageProcessor({ registry: new CatalogRegistry([basicCatalog]) });
    expect(processor.process({ version: "1.0", createSurface: { surfaceId: "trip", dataModel: { date: value }, components: [
      { id: "root", component: "Column", children: ["field", "text"] },
      { id: "field", component: "DateTimeInput", label: "Departure", value: path("/date"), enableDate: true, enableTime: true },
      { id: "text", component: "Text",
        text: { "@call": "formatDate", args: { value: path("/date"), format: "yyyy-MM-dd'T'HH:mm" } } },
    ] } })).toBe(true);
    render(<A2UICanvas processor={processor} surfaceId="trip" />);
    const input = screen.getByLabelText<HTMLInputElement>("Departure");
    expect(input.value).toBe(shown);
    expect(await screen.findByText(shown)).toBeTruthy();
    fireEvent.change(input, { target: { value: "2025-07-16T20:15" } });
    expect(processor.getSurface("trip")?.model.read("/date")).toBe(edited);
    expect(input.value).toBe("2025-07-16T20:15");
    expect(await screen.findByText("2025-07-16T20:15")).toBeTruthy();
    cleanup();
  }
});

test("button checks gate event dispatch and the event uses the latest model", async () => {
  const { props, model, onMessage } = setup();
  render(<Button {...props} id="save" child="label" renderChild={() => "Save"} variant="primary"
    action={event} {...{ "@checks": [required] }} />);
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Save" });
  await screen.findByText("Enter a name");
  expect(button.disabled).toBe(true);
  act(() => { model.update({ path: "/name", value: "Lin" }); });
  await waitFor(() => { expect(button.disabled).toBe(false); });
  fireEvent.click(button);
  await waitFor(() => { expect(onMessage).toHaveBeenCalledOnce(); });
  expect(onMessage.mock.calls[0]?.[0]).toMatchObject({ action: { sourceComponentId: "save", name: "save", context: { name: "Lin" } } });
});

test("a catalog Button can trigger a Modal and still send its event once", async () => {
  const { props, onMessage } = setup();
  const surface = props.processor.getSurface(props.surfaceId);
  if (!surface) throw new Error("Missing surface");
  render(<Modal surface={surface} trigger="save" content="details" renderChild={id =>
    id === "save" ? <Button {...props} id={id} action={event} child="label" renderChild={() => "Save"} /> : "Details"
  } />);
  const trigger = screen.getByRole("button", { name: "Save" });
  expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
  fireEvent.click(trigger);
  expect(screen.getByRole("dialog")).toBeTruthy();
  await waitFor(() => { expect(onMessage).toHaveBeenCalledOnce(); });
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
});

test.each([false, true])("remote actions block repeated clicks and settle after a reply, failure=%s", async failure => {
  const { props, onMessage } = setup();
  render(<Button {...props} id="save" child="label" renderChild={() => "Confirm"}
    action={{ functionCall: { "@call": "reserve" } }} />);
  const button = screen.getByRole<HTMLButtonElement>("button");
  fireEvent.click(button);
  fireEvent.click(button);
  // Native disabling would drop keyboard focus.
  expect(button.disabled).toBe(false);
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(button.getAttribute("aria-busy")).toBe("true");
  expect(screen.getByRole("status")).toBeTruthy();
  await waitFor(() => { expect(onMessage).toHaveBeenCalledOnce(); });
  const frame = onMessage.mock.calls[0]?.[0];
  if (!frame || !("callAgentFunction" in frame)) throw new Error("No agent call");
  const { functionCallId } = frame.callAgentFunction;
  act(() => {
    props.processor.process({ version: "1.0", agentFunctionResponse: { functionCallId,
      ...(failure ? { error: { code: "BUSY", message: "Busy" } } : { value: null }),
    } });
  });
  await waitFor(() => { expect(button.getAttribute("aria-disabled")).toBe("false"); });
  expect(screen.queryByRole("status")).toBeNull();
  expect(Boolean(screen.queryByRole("alert"))).toBe(failure);
});
