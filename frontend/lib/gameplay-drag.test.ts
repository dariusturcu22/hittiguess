import { describe, expect, it, vi } from "vitest";

import { heldCardPointerY, PHONE_HELD_CARD_SCALE, scrollTimelineAtEdge, timelineEdgeScrollDirection } from "./gameplay-drag";

const TRACK_BOUNDS = { left: 100, right: 1100 } as DOMRect;
const TRACK = { getBoundingClientRect: () => TRACK_BOUNDS } as HTMLDivElement;
const MAXIMUM_SCROLL_LEFT = 28;
const EDGE_STEP_PIXELS = 14;

function createScrollableTrack() {
  const scrollBy = vi.fn(({ left }: ScrollToOptions = {}) => {
    const delta = left ?? 0;
    track.scrollLeft = Math.max(0, Math.min(MAXIMUM_SCROLL_LEFT, track.scrollLeft + delta));
  });
  const track = {
    scrollLeft: 0,
    getBoundingClientRect: () => TRACK_BOUNDS,
    scrollBy,
  };
  return {
    element: track as unknown as HTMLDivElement,
    scrollBy,
  };
}

describe("gameplay drag edge scrolling", () => {
  it("scrolls back near the left edge and forward near the right edge", () => {
    expect(timelineEdgeScrollDirection(TRACK, 120)).toBe(-1);
    expect(timelineEdgeScrollDirection(TRACK, 1080)).toBe(1);
    expect(timelineEdgeScrollDirection(TRACK, 600)).toBe(0);
  });

  it("steps the track while scrolling moves it and returns false at the edge boundary", () => {
    const { element, scrollBy } = createScrollableTrack();

    expect(scrollTimelineAtEdge(element, 1080)).toBe(true);
    expect(scrollTimelineAtEdge(element, 1080)).toBe(true);
    expect(scrollTimelineAtEdge(element, 1080)).toBe(false);
    expect(scrollBy).toHaveBeenCalledTimes(3);
    expect(scrollBy).toHaveBeenCalledWith({ left: EDGE_STEP_PIXELS });
    expect(scrollTimelineAtEdge(element, 600)).toBe(false);
    expect(scrollBy).toHaveBeenCalledTimes(3);
  });
});

describe("held card position on a phone", () => {
  const ROW = { trackTop: 340, trackBottom: 520, cardSizePixels: 132, liftPixels: 92, verticalReachPixels: 110 };

  it("stays above the timeline row while the finger is over it", () => {
    const drawnCenter = heldCardPointerY({ ...ROW, pointerY: 430 }) - ROW.liftPixels;
    expect(drawnCenter + (ROW.cardSizePixels * PHONE_HELD_CARD_SCALE) / 2).toBeLessThan(ROW.trackTop);
  });

  it("follows the finger above the row and outside the drop zone", () => {
    expect(heldCardPointerY({ ...ROW, pointerY: 260 })).toBe(260);
    expect(heldCardPointerY({ ...ROW, pointerY: 700 })).toBe(700);
  });
});
