import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Button, Checkbox, Input, Select, Slider, Switch, Textarea } from "../../../src/ui";

afterEach(cleanup);

test("native controls expose their DOM refs, stable slots and form values", async () => {
  const user = userEvent.setup();
  const button = createRef<HTMLButtonElement>();
  const input = createRef<HTMLInputElement>();
  const textarea = createRef<HTMLTextAreaElement>();
  const checkbox = createRef<HTMLInputElement>();
  const toggle = createRef<HTMLInputElement>();
  const slider = createRef<HTMLInputElement>();
  const select = createRef<HTMLSelectElement>();
  const submit = vi.fn();
  const { unmount } = render(
    <form aria-label="Trip" onSubmit={event => { event.preventDefault(); submit(); }}>
      <Input name="city" aria-label="City" ref={input} />
      <Textarea name="notes" aria-label="Notes" ref={textarea} />
      <Checkbox name="bag" aria-label="Bag" ref={checkbox} />
      <Switch name="alerts" aria-label="Alerts" ref={toggle} />
      <Slider name="time" aria-label="Time" min={5} max={30} step={5} defaultValue={10} ref={slider} />
      <Select name="seat" aria-label="Seat" ref={select}><option>A</option><option>B</option></Select>
      <Button ref={button}>Preview</Button>
      <Button type="submit">Save</Button>
    </form>,
  );
  const refs = { button, input, textarea, checkbox, switch: toggle, slider, select };
  for (const [name, ref] of Object.entries(refs)) {
    expect(ref.current?.dataset.slot).toBe("oc-" + name);
  }
  await user.type(screen.getByRole("textbox", { name: "City" }), "Kyoto");
  await user.type(screen.getByRole("textbox", { name: "Notes" }), "Hello");
  await user.click(screen.getByRole("checkbox"));
  screen.getByRole("switch").focus();
  await user.keyboard(" ");
  fireEvent.change(screen.getByRole("slider"), { target: { value: "25" } });
  await user.selectOptions(screen.getByRole("combobox"), "B");
  await user.click(screen.getByText("Preview"));
  expect(submit).not.toHaveBeenCalled();
  await user.click(screen.getByText("Save"));
  expect(submit).toHaveBeenCalledOnce();
  const form = screen.getByRole<HTMLFormElement>("form");
  expect(Object.fromEntries(new FormData(form))).toEqual({
    city: "Kyoto", notes: "Hello", bag: "on", alerts: "on", time: "25", seat: "B",
  });
  unmount();
  for (const ref of Object.values(refs)) expect(ref.current).toBeNull();
});

test("asChild composes refs, classes and handlers on one element for each primitive", async () => {
  const events: string[] = [];
  const ref = createRef<HTMLAnchorElement>();
  const child = createRef<HTMLAnchorElement>();
  const { container } = render(
    <>
      <Button asChild ref={ref} variant="borderless" className="px-1 px-3" onClick={() => events.push("outer")}>
        <a href="#trip" ref={child} className="link" onClick={() => events.push("inner")}>Trip</a>
      </Button>
      <Input asChild><input /></Input>
      <Textarea asChild><textarea /></Textarea>
      <Checkbox asChild><input /></Checkbox>
      <Switch asChild><input /></Switch>
      <Slider asChild><input /></Slider>
      <Select asChild><select><option>Kyoto</option></select></Select>
    </>,
  );
  expect(Array.from(container.children, node => node.getAttribute("data-slot"))).toEqual([
    "oc-button", "oc-input", "oc-textarea", "oc-checkbox", "oc-switch", "oc-slider", "oc-select",
  ]);
  const link = screen.getByRole("link");
  expect(child.current).toBe(link);
  expect(ref.current).toBe(link);
  expect(link.getAttribute("type")).toBeNull();
  expect(link.className).toContain("link");
  expect(link.className).toContain("px-3");
  expect(link.className).not.toContain("px-1");
  await userEvent.setup().click(link);
  expect(events).toEqual(["inner", "outer"]);
  expect(screen.getByRole("switch")).toBeInstanceOf(HTMLInputElement);
  expect(screen.getByRole("slider")).toBeInstanceOf(HTMLInputElement);
  expect(screen.getByRole("checkbox")).toBeInstanceOf(HTMLInputElement);
});

test("controlled changes, validation and disabled states follow native contracts", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const click = vi.fn();
  render(
    <form aria-label="Preferences">
      <Input required aria-label="Name" />
      <Switch checked={false} onChange={change} aria-label="Alerts" />
      <Checkbox disabled onChange={change} aria-label="Bag" />
      <Button disabled onClick={click}>Save</Button>
    </form>,
  );
  expect(screen.getByRole<HTMLFormElement>("form").checkValidity()).toBe(false);
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button"));
  expect(click).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
  await user.click(screen.getByRole("switch"));
  expect(change).toHaveBeenCalledOnce();
  expect(screen.getByRole<HTMLInputElement>("switch").checked).toBe(false);
});
