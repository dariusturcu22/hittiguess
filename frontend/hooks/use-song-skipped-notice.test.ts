import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SONG_SKIPPED_NOTICE_DURATION_MILLISECONDS } from "@/lib/song-skip";
import { useSongSkippedNotice } from "./use-song-skipped-notice";

const PART_OF_THE_DURATION_MILLISECONDS = SONG_SKIPPED_NOTICE_DURATION_MILLISECONDS - 1_000;

describe("useSongSkippedNotice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides the notice after its duration and restarts the timer on a second skip", () => {
    const { result } = renderHook(() => useSongSkippedNotice());
    expect(result.current.isNoticeVisible).toBe(false);

    act(() => result.current.showNotice());
    act(() => vi.advanceTimersByTime(PART_OF_THE_DURATION_MILLISECONDS));
    act(() => result.current.showNotice());
    act(() => vi.advanceTimersByTime(PART_OF_THE_DURATION_MILLISECONDS));
    expect(result.current.isNoticeVisible).toBe(true);

    act(() => vi.advanceTimersByTime(SONG_SKIPPED_NOTICE_DURATION_MILLISECONDS));
    expect(result.current.isNoticeVisible).toBe(false);
  });
});
