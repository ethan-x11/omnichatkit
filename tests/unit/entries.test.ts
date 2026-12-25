import { expect, test } from "vitest";
import { createOmniChatStore } from "../../src/core";
import { SurfaceDataModel } from "../../src/a2ui";

test("universal entries load in Node without a DOM", () => {
  expect(typeof window).toBe("undefined");
  expect(typeof document).toBe("undefined");
  expect(createOmniChatStore({ instanceId: "node" }).getState().instanceId).toBe("node");
  expect(new SurfaceDataModel({ city: "Kyoto" }).read("/city")).toBe("Kyoto");
});
