import { describe, expect, it, vi } from "vitest";

import { scrollTimelineAtEdge, timelineEdgeScrollDirection } from "./gameplay-drag";

const TRACK_BOUNDS = { left: 100, right: 1100 } as DOMRect;
const TRACK = { getBoundingClientRect: () => TRACK_BOUNDS } as HTMLDivElement;
const SCROLLABLE_TRACK = {
  getBoundingClientRect: () => TRACK_BOUNDS,
  scrollBy: vi.fn(),
} as unknown as HTMLDivElement;

describe("gameplay drag edge scrolling", () => {
  it("scrolls back near the left edge and forward near the right edge", () => {
    expect(timelineEdgeScrollDirection(TRACK, 120)).toBe(-1);
    expect(timelineEdgeScrollDirection(TRACK, 1080)).toBe(1);
    expect(timelineEdgeScrollDirection(TRACK, 600)).toBe(0);
  });

  it("steps the track once per call while the pointer rests at an edge", () => {
    const scrollBy = SCROLLABLE_TRACK.scrollBy as unknown as ReturnType<typeof vi.fn>;
    scrollBy.mockClear();

    expect(scrollTimelineAtEdge(SCROLLABLE_TRACK, 1080)).toBe(true);
    expect(scrollTimelineAtEdge(SCROLLABLE_TRACK, 1080)).toBe(true);
    expect(scrollBy).toHaveBeenCalledTimes(2);
    expect(scrollBy).toHaveBeenCalledWith({ left: 14 });
    expect(scrollTimelineAtEdge(SCROLLABLE_TRACK, 600)).toBe(false);
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });
});
