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
const HELD_CARD_TIMELINE_CLEARANCE_PIXELS = 10;

// Keeps the held card above the timeline row while the finger is in the drop zone.
// Returns the pointer height the held card is drawn from; hit testing keeps using the real finger.
export function heldCardPointerY({ pointerY, trackTop, trackBottom, cardSizePixels, liftPixels, verticalReachPixels }: {
  pointerY: number;
  trackTop: number;
  trackBottom: number;
  cardSizePixels: number;
  liftPixels: number;
  verticalReachPixels: number;
}): number {
  if (pointerY < trackTop - verticalReachPixels || pointerY > trackBottom + verticalReachPixels) return pointerY;
  const lowestCardCenter = trackTop - HELD_CARD_TIMELINE_CLEARANCE_PIXELS - (cardSizePixels * PHONE_HELD_CARD_SCALE) / 2;
  return Math.min(pointerY, lowestCardCenter + liftPixels);
}
