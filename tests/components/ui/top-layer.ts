import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

// jsdom does not implement the HTML top layer. Chromium verifies inertness and native focus.
export function mockTopLayer() {
  beforeEach(() => {
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value(this: HTMLDialogElement) {
        this.open = true;
        this.querySelector("button")?.focus();
      } },
      close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; } },
    });
    Object.defineProperties(HTMLElement.prototype, {
      showPopover: { configurable: true, value(this: HTMLElement) { this.style.display = "block"; } },
      hidePopover: { configurable: true, value(this: HTMLElement) { this.style.display = "none"; } },
    });
  });
  afterEach(() => {
    cleanup();
    for (const key of ["showModal", "close"]) Reflect.deleteProperty(HTMLDialogElement.prototype, key);
    for (const key of ["showPopover", "hidePopover"]) Reflect.deleteProperty(HTMLElement.prototype, key);
  });
}
