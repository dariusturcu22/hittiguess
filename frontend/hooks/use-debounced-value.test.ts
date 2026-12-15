import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SEARCH_DEBOUNCE_MILLISECONDS,
  useDebouncedValue,
} from "./use-debounced-value";

describe("useDebouncedValue", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps only the last value after the delay passes", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, SEARCH_DEBOUNCE_MILLISECONDS),
      { initialProps: { value: "h" } },
    );

    rerender({ value: "hi" });
    rerender({ value: "hit" });
    expect(result.current).toBe("h");

    act(() => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MILLISECONDS);
    });

    expect(result.current).toBe("hit");
  });
});
