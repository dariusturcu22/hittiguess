import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PhoneKeyboardFixes } from "@/components/phone-keyboard-fixes";

const FULL_HEIGHT = 800;
const HEIGHT_WITH_KEYBOARD = 480;

class FakeViewport extends EventTarget {
  height = FULL_HEIGHT;
  offsetTop = 0;
  changeHeight(height: number) {
    this.height = height;
    act(() => { this.dispatchEvent(new Event("resize")); });
  }
}

function renderFields(lastFieldBottom: number) {
  render(<>
    <PhoneKeyboardFixes />
    <label data-above-keyboard="guess"><input aria-label="Artist" /></label>
    <label data-above-keyboard="guess" data-testid="last"><input aria-label="Title" /></label>
    <input aria-label="Other" />
  </>);
  const lastField = screen.getByTestId("last");
  lastField.getBoundingClientRect = () => ({ bottom: lastFieldBottom }) as DOMRect;
  lastField.scrollIntoView = vi.fn();
  return lastField;
}

describe("PhoneKeyboardFixes", () => {
  let viewport: FakeViewport;
  beforeEach(() => {
    vi.useFakeTimers();
    viewport = new FakeViewport();
    vi.stubGlobal("visualViewport", viewport);
    vi.stubGlobal("scrollTo", vi.fn());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the last field of the group when the keyboard covers it", () => {
    const lastField = renderFields(700);
    screen.getByRole("textbox", { name: "Artist" }).focus();
    viewport.changeHeight(HEIGHT_WITH_KEYBOARD);
    expect(lastField.scrollIntoView).toHaveBeenCalledWith({ block: "end" });
  });

  it("does not scroll when the group is visible or another field is active", () => {
    const lastField = renderFields(400);
    screen.getByRole("textbox", { name: "Artist" }).focus();
    viewport.changeHeight(HEIGHT_WITH_KEYBOARD);
    lastField.getBoundingClientRect = () => ({ bottom: 700 }) as DOMRect;
    screen.getByRole("textbox", { name: "Other" }).focus();
    viewport.changeHeight(HEIGHT_WITH_KEYBOARD - 1);
    expect(lastField.scrollIntoView).not.toHaveBeenCalled();
  });

  it("redraws the page only after the keyboard closes", () => {
    renderFields(400);
    viewport.changeHeight(HEIGHT_WITH_KEYBOARD);
    vi.runAllTimers();
    expect(window.scrollTo).not.toHaveBeenCalled();
    viewport.changeHeight(FULL_HEIGHT);
    vi.runAllTimers();
    expect(window.scrollTo).toHaveBeenCalledWith(window.scrollX, window.scrollY);
  });
});
