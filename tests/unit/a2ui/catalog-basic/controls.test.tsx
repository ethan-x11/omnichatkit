import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { A2UIMessageProcessor, type ValidationResult } from "../../../../src/a2ui";
import { Button, CheckBox, ChoicePicker, DateTimeInput, Slider, TextField } from "../../../../src/a2ui/catalog-basic";

afterEach(cleanup);

function setup() {
  const processor = new A2UIMessageProcessor();
  const surfaceId = "s";
  processor.process({ version: "1.0", createSurface: { surfaceId, dataModel: {
    name: "Lin", validation: { valid: false, message: "Unavailable" }, date: "2026-12-25T09:15+05:30",
  } } });
  const model = processor.getSurface(surfaceId)?.model;
  if (!model) throw new Error("Missing model");
  return { props: { processor, surfaceId }, model };
}

const name = { "@path": "/name" };
const rule = { condition: { "@path": "/validation" }, message: "Fallback" };

test("server snapshots expose native editors, accessible bounds and safe initial values", () => {
  const { props } = setup();
  expect(() => html(<CheckBox {...props} surfaceId="gone" value label="Consent" />)).toThrow(/surface/);
  const base = { ...props, label: "Name", value: name };
  expect(html(<TextField {...base} />)).toContain('value="Lin"');
  expect(html(<TextField {...base} value={{ "@path": "/missing" }} />)).toContain('value=""');
  expect(html(<TextField {...base} value={rule.condition} variant="longText" />)).toContain("Unavailable");
  expect(html(<TextField {...base} variant="number" />)).toContain('type="number"');
  expect(html(<TextField {...base} variant="obscured" />)).toContain('type="password"');
  expect(html(<CheckBox {...props} label="Save" value />)).toContain("checked");
  expect(html(<Slider {...props} value={name} max={10} />)).toContain('aria-valuenow="0"');
  expect(html(<Slider {...props} value={20} max={10} steps={4} />)).toContain('step="2.5"');
  const date = { ...props, value: { "@path": "/date" }, max: "2027-01-01T00:00Z" };
  expect(html(<DateTimeInput {...date} />)).toBe("");
  expect(html(<DateTimeInput {...date} enableTime />)).toContain('type="time"');
  expect(html(<DateTimeInput {...date} enableDate />)).toContain('type="date"');
  expect(html(<DateTimeInput {...date} enableDate enableTime />)).toContain('value="2026-12-25T09:15"');
});

test("date fields take the parts they can show and leave out what a browser would reject", () => {
  const { props } = setup();
  const read = (mode: "date" | "time" | "both", value: string, min: string, max: string) => {
    render(<DateTimeInput {...props} label="When" value={value} min={min} max={max}
      enableDate={mode !== "time"} enableTime={mode !== "date"} />);
    const input = screen.getByLabelText<HTMLInputElement>("When");
    const shown = [input.value, input.min, input.max];
    cleanup();
    return shown;
  };
  expect(read("date", "2027-03-14T09:30:00Z", "2027-03-01T08:00:00Z", "2027-03-31"))
    .toEqual(["2027-03-14", "2027-03-01", "2027-03-31"]);
  expect(read("time", "2027-03-14T09:30:00Z", "08:00:00Z", "2027-03-31T18:00:00+05:30"))
    .toEqual(["09:30:00", "08:00:00", "18:00:00"]);
  // A plain date starts at midnight, but as a maximum it includes the whole day.
  expect(read("both", "2027-03-14", "2027-03-01", "2027-03-31"))
    .toEqual(["2027-03-14T00:00", "2027-03-01T00:00", "2027-03-31T23:59"]);
  for (const value of ["2027-03-14T09:30+0530", "2027-03-14t09:30z", "2027-03-14 09:30:00.000000+00"]) {
    expect(read("both", value, "", "")[0], value).toBe("2027-03-14T09:30");
  }
  // Chromium accepts six-digit years, so a field must not clear itself while one is typed.
  expect(read("date", "20270-03-14", "", "")[0]).toBe("20270-03-14");
  expect(read("both", "soon", "", "")[0]).toBe("");
});

test("server buttons are blocked during checks and choice variants reflect their selections", () => {
  const { props } = setup();
  const action = { event: { name: "save" } };
  const button = { ...props, action, id: "save", child: "label", renderChild: () => "Save" };
  expect(html(<Button {...button} />)).toContain("oc-outline");
  expect(html(<Button {...button} variant="borderless" {...{ "@checks": [rule] }} />)).toContain("disabled");
  const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
  expect(html(<ChoicePicker {...props} options={options} value={["a"]} />)).toContain("checked");
  expect(html(<ChoicePicker {...props} options={options} value={["a"]} displayStyle="chips" filterable />)).toMatch(/type="radio"[^>]*checked/u);
  expect(html(<ChoicePicker {...props} options={options} value={["a"]} displayStyle="chips" variant="multipleSelection" />))
    .toContain('aria-pressed="true"');
  expect(html(<ChoicePicker {...props} options={[]} value={name} />)).toContain("No matches");
});

test("an obsolete check cannot replace the current result or issue the next check", async () => {
  const { props, model } = setup();
  let finish!: (value: ValidationResult) => void;
  const stale = new Promise<ValidationResult>(resolve => { finish = resolve; });
  const check = vi.spyOn(props.processor, "check").mockReturnValueOnce(stale);
  render(<TextField {...props} value={name} label="Name" {...{ "@checks": [rule, rule] }} />);
  act(() => { model.update({ path: "/name", value: "Tim" }); });
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Unavailable");
  await act(async () => {
    finish({ valid: true });
    await stale;
  });
  expect(check).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("alert").textContent).toBe("Unavailable");
});

test("literal edits stay local, computed values are read only and recompute on changes", async () => {
  const { props, model } = setup();
  const { rerender } = render(<CheckBox {...props} label="Toggle" value={false} />);
  const checkbox = screen.getByRole<HTMLInputElement>("checkbox");
  fireEvent.click(checkbox);
  expect(checkbox.checked).toBe(true);
  const value = { "@call": "formatString", args: { value: "Hello ${/name}" } };
  rerender(<TextField {...props} label="Greeting" value={value} />);
  const input = screen.getByRole<HTMLInputElement>("textbox");
  expect(input.disabled).toBe(true);
  await waitFor(() => { expect(input.value).toBe("Hello Lin"); });
  act(() => { model.update({ path: "/name", value: "Tim" }); });
  await waitFor(() => { expect(input.value).toBe("Hello Tim"); });
});

test("an unsuccessful write keeps the prior value and can be retried with its original offset", () => {
  const { props, model } = setup();
  vi.spyOn(model, "update").mockImplementationOnce(() => { throw new RangeError("Too large"); });
  render(<DateTimeInput {...props} enableDate enableTime value={{ "@path": "/date" }} />);
  const date = screen.getByLabelText<HTMLInputElement>("Date and time");
  const change = () => fireEvent.change(date, { target: { value: "2026-12-26T12:30" } });
  change();
  expect(screen.getByRole("alert").textContent).toContain("Could not save");
  expect(date.value).toBe("2026-12-25T09:15");
  change();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(model.read("/date")).toBe("2026-12-26T12:30+05:30");
});

test("rejected evaluations give a safe diagnostic", async () => {
  const { props } = setup();
  vi.spyOn(props.processor, "check").mockRejectedValueOnce(new Error("internal details"));
  render(<TextField {...props} label="Name" value={name} {...{ "@checks": [rule] }} />);
  expect((await screen.findByRole("alert")).textContent).toBe("Could not evaluate control");
});
