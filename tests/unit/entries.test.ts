import { expect, test } from "vitest";
import { __entry as core } from "../../src/core";
import { __entry as a2ui } from "../../src/a2ui";

test("universal entries load in Node without a DOM", () => {
  expect(typeof window).toBe("undefined");
  expect(typeof document).toBe("undefined");
  expect([core, a2ui]).toEqual(["omnichatkit/core", "omnichatkit/a2ui"]);
});
