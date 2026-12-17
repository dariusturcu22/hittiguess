import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useViewportSize } from "./use-viewport-size";

const INITIAL_WIDTH_PIXELS = window.innerWidth;
const RESIZED_WIDTH_PIXELS = 1440;

function resizeTo(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  window.dispatchEvent(new Event("resize"));
}

describe("useViewportSize", () => {
  afterEach(() => resizeTo(INITIAL_WIDTH_PIXELS));

  it("follows the window when it resizes", () => {
    const { result } = renderHook(() => useViewportSize());
    expect(result.current.width).toBe(INITIAL_WIDTH_PIXELS);

    act(() => resizeTo(RESIZED_WIDTH_PIXELS));

    expect(result.current.width).toBe(RESIZED_WIDTH_PIXELS);
  });
});
