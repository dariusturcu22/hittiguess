import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSecondsLeft } from "./use-seconds-left";

const NOW = new Date("2026-12-29T12:00:00Z");

function deadlineIn(seconds: number): string {
  return new Date(NOW.getTime() + seconds * 1_000).toISOString();
}

describe("useSecondsLeft", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => vi.useRealTimers());

  it("counts down and stops at zero", () => {
    const { result } = renderHook(() => useSecondsLeft(deadlineIn(3)));
    expect(result.current).toBe(3);

    act(() => vi.advanceTimersByTime(1_000));
    expect(result.current).toBe(2);

    act(() => vi.advanceTimersByTime(5_000));
    expect(result.current).toBe(0);
  });

  it("follows a new deadline at once and shows nothing without one", () => {
    const { result, rerender } = renderHook(({ deadline }: { deadline: string | undefined }) => useSecondsLeft(deadline), { initialProps: { deadline: deadlineIn(3) as string | undefined } });

    rerender({ deadline: deadlineIn(30) });
    expect(result.current).toBe(30);

    rerender({ deadline: undefined });
    expect(result.current).toBeUndefined();
  });
});
