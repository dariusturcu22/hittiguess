import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEAVE_DURATION_MILLISECONDS, useLeavingValue } from "./use-leaving-value";

describe("useLeavingValue", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps the last value until its leave motion ends", () => {
    const { result, rerender } = renderHook(({ value }: { value: string | null }) => useLeavingValue(value), { initialProps: { value: "Song skipped" as string | null } });
    expect(result.current).toEqual({ shownValue: "Song skipped", isLeaving: false });

    rerender({ value: null });
    expect(result.current).toEqual({ shownValue: "Song skipped", isLeaving: true });

    act(() => vi.advanceTimersByTime(LEAVE_DURATION_MILLISECONDS));
    expect(result.current).toEqual({ shownValue: null, isLeaving: false });
  });
});
