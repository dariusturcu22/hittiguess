// The card size follows the screen class, so the timeline stays the largest element.
// A 1440px desktop shows 260px cards and larger screens grow them to 340px.
export const PHONE_CARD_SIZE_PIXELS = 132;
export const TABLET_CARD_SIZE_PIXELS = 168;
export const DESKTOP_CARD_SIZE_PIXELS = 260;
export const LARGE_CARD_SIZE_PIXELS = 340;

export const TABLET_MINIMUM_WIDTH_PIXELS = 768;
export const DESKTOP_MINIMUM_WIDTH_PIXELS = 1280;
export const LARGE_MINIMUM_WIDTH_PIXELS = 1600;

// A card never takes more than this share of the window height, so the rows around it keep their room.
export const CARD_SIZE_MAXIMUM_HEIGHT_RATIO = 0.28;

// The header and turn notice above the DJ stage, the footer below it, and the timeline row padding.
const DJ_STAGE_RESERVED_HEIGHT_PIXELS = 284;
const DJ_SIDE_CONTROLS_HEIGHT_PIXELS = 216;

export const PHONE_TIMELINE_GAP_PIXELS = 8;
export const TABLET_TIMELINE_GAP_PIXELS = 10;
export const DESKTOP_TIMELINE_GAP_PIXELS = 12;

export const PHONE_TIMELINE_FADE_PIXELS = 48;
export const TABLET_TIMELINE_FADE_PIXELS = 72;
export const DESKTOP_TIMELINE_FADE_PIXELS = 110;

export const PHONE_HIDDEN_CARD_SIZE_PIXELS = 96;
export const TABLET_HIDDEN_CARD_SIZE_PIXELS = 104;
export const DESKTOP_HIDDEN_CARD_SIZE_PIXELS = 112;
// A short phone shrinks the hidden card so it does not cover the timer.
export const SHORT_PHONE_MAXIMUM_HEIGHT_PIXELS = 700;
export const SHORT_PHONE_HIDDEN_CARD_SIZE_PIXELS = 56;
export const SHORT_PHONE_CARD_SIZE_PIXELS = 112;
export const HIDDEN_CARD_MAXIMUM_HEIGHT_RATIO = 0.1;

const FONT_SEARCH_PRECISION_PIXELS = 0.25;

export function computeGameplayCardSize(viewportWidth: number, viewportHeight: number = Number.POSITIVE_INFINITY): number {
  if (viewportWidth < TABLET_MINIMUM_WIDTH_PIXELS && viewportHeight <= SHORT_PHONE_MAXIMUM_HEIGHT_PIXELS) return SHORT_PHONE_CARD_SIZE_PIXELS;
  const heightLimit = Math.max(PHONE_CARD_SIZE_PIXELS, Math.round(viewportHeight * CARD_SIZE_MAXIMUM_HEIGHT_RATIO));
  return Math.min(cardSizeForWidth(viewportWidth), heightLimit);
}

// While the DJ plays a song, the timeline moves down and shrinks if the DJ controls need the height.
export function computeDjTimelineCardSize(viewportHeight: number, cardSizePixels: number): number {
  const spaceLeft = viewportHeight - DJ_STAGE_RESERVED_HEIGHT_PIXELS - DJ_SIDE_CONTROLS_HEIGHT_PIXELS;
  return Math.min(cardSizePixels, Math.max(PHONE_CARD_SIZE_PIXELS, spaceLeft));
}

function cardSizeForWidth(viewportWidth: number): number {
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
export function computeHiddenCardSize(viewportWidth: number, viewportHeight: number = Number.POSITIVE_INFINITY): number {
  if (viewportWidth < TABLET_MINIMUM_WIDTH_PIXELS && viewportHeight <= SHORT_PHONE_MAXIMUM_HEIGHT_PIXELS) return SHORT_PHONE_HIDDEN_CARD_SIZE_PIXELS;
  const heightLimit = Math.round(viewportHeight * HIDDEN_CARD_MAXIMUM_HEIGHT_RATIO);
  if (viewportWidth >= DESKTOP_MINIMUM_WIDTH_PIXELS) return Math.min(DESKTOP_HIDDEN_CARD_SIZE_PIXELS, heightLimit);
  if (viewportWidth >= TABLET_MINIMUM_WIDTH_PIXELS) return Math.min(TABLET_HIDDEN_CARD_SIZE_PIXELS, heightLimit);
  return Math.min(PHONE_HIDDEN_CARD_SIZE_PIXELS, heightLimit);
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
