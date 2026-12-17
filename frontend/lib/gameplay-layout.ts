// The card size follows the screen class, so the timeline stays the largest element.
// A 1440px desktop shows 260px cards and larger screens grow them to 340px.
export const PHONE_CARD_SIZE_PIXELS = 132;
export const TABLET_CARD_SIZE_PIXELS = 168;
export const DESKTOP_CARD_SIZE_PIXELS = 260;
export const LARGE_CARD_SIZE_PIXELS = 340;

export const TABLET_MINIMUM_WIDTH_PIXELS = 768;
export const DESKTOP_MINIMUM_WIDTH_PIXELS = 1280;
export const LARGE_MINIMUM_WIDTH_PIXELS = 1600;

export const PHONE_TIMELINE_GAP_PIXELS = 8;
export const TABLET_TIMELINE_GAP_PIXELS = 10;
export const DESKTOP_TIMELINE_GAP_PIXELS = 12;

export const PHONE_TIMELINE_FADE_PIXELS = 48;
export const TABLET_TIMELINE_FADE_PIXELS = 72;
export const DESKTOP_TIMELINE_FADE_PIXELS = 110;

export const PHONE_HIDDEN_CARD_SIZE_PIXELS = 96;
export const TABLET_HIDDEN_CARD_SIZE_PIXELS = 104;
export const DESKTOP_HIDDEN_CARD_SIZE_PIXELS = 112;

const FONT_SEARCH_PRECISION_PIXELS = 0.25;

export function computeGameplayCardSize(viewportWidth: number): number {
  if (viewportWidth >= LARGE_MINIMUM_WIDTH_PIXELS) return LARGE_CARD_SIZE_PIXELS;
  if (viewportWidth >= DESKTOP_MINIMUM_WIDTH_PIXELS) return DESKTOP_CARD_SIZE_PIXELS;
  if (viewportWidth >= TABLET_MINIMUM_WIDTH_PIXELS) return TABLET_CARD_SIZE_PIXELS;
  return PHONE_CARD_SIZE_PIXELS;
}

export function computeTimelineGap(viewportWidth: number): number {
  if (viewportWidth >= DESKTOP_MINIMUM_WIDTH_PIXELS) return DESKTOP_TIMELINE_GAP_PIXELS;
  if (viewportWidth >= TABLET_MINIMUM_WIDTH_PIXELS) return TABLET_TIMELINE_GAP_PIXELS;
  return PHONE_TIMELINE_GAP_PIXELS;
}

export function computeTimelineFade(viewportWidth: number): number {
  if (viewportWidth >= DESKTOP_MINIMUM_WIDTH_PIXELS) return DESKTOP_TIMELINE_FADE_PIXELS;
  if (viewportWidth >= TABLET_MINIMUM_WIDTH_PIXELS) return TABLET_TIMELINE_FADE_PIXELS;
  return PHONE_TIMELINE_FADE_PIXELS;
}

// The hidden card waits small above the timeline until a drag picks it up.
export function computeHiddenCardSize(viewportWidth: number): number {
  if (viewportWidth >= DESKTOP_MINIMUM_WIDTH_PIXELS) return DESKTOP_HIDDEN_CARD_SIZE_PIXELS;
  if (viewportWidth >= TABLET_MINIMUM_WIDTH_PIXELS) return TABLET_HIDDEN_CARD_SIZE_PIXELS;
  return PHONE_HIDDEN_CARD_SIZE_PIXELS;
}

// A row wider than the track opens in its middle, so the first view shows both neighbors.
export function timelineStartScrollLeft(scrollWidth: number, clientWidth: number): number {
  return Math.max(0, (scrollWidth - clientWidth) / 2);
}

// Tries the maximum size first so fitting text never shrinks.
export function fitFontSize(maximumSize: number, minimumSize: number, fits: (size: number) => boolean): number {
  if (maximumSize <= minimumSize || fits(maximumSize)) return Math.max(maximumSize, minimumSize);
  if (!fits(minimumSize)) return minimumSize;
  let fittingSize = minimumSize;
  let overflowingSize = maximumSize;
  while (overflowingSize - fittingSize > FONT_SEARCH_PRECISION_PIXELS) {
    const candidateSize = (fittingSize + overflowingSize) / 2;
    if (fits(candidateSize)) fittingSize = candidateSize;
    else overflowingSize = candidateSize;
  }
  return fittingSize;
}
