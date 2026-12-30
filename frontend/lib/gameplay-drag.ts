const EDGE_SCROLL_ZONE_PIXELS = 72;
const EDGE_SCROLL_STEP_PIXELS = 14;

type TimelineTrackBounds = Pick<HTMLDivElement, "getBoundingClientRect">;

export function timelineEdgeScrollDirection(track: TimelineTrackBounds, pointerX: number): -1 | 0 | 1 {
  const trackBounds = track.getBoundingClientRect();
  if (pointerX < trackBounds.left + EDGE_SCROLL_ZONE_PIXELS) return -1;
  if (pointerX > trackBounds.right - EDGE_SCROLL_ZONE_PIXELS) return 1;
  return 0;
}

export function scrollTimelineAtEdge(track: HTMLDivElement | null, pointerX: number): boolean {
  if (!track) return false;
  const direction = timelineEdgeScrollDirection(track, pointerX);
  if (direction === 0) return false;
  const previousScrollLeft = track.scrollLeft;
  track.scrollBy({ left: direction * EDGE_SCROLL_STEP_PIXELS });
  return track.scrollLeft !== previousScrollLeft;
}

export const PHONE_HELD_CARD_SCALE = 0.72;
