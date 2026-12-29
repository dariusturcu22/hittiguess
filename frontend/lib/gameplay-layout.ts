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
export const CARD_SIZE_MAXIMUM_HEIGHT_RATIO = 0.37;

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

// Half of a betting spot and the free room between that spot and the edge of the screen.
const BET_SPOT_ROOM_PIXELS = 26;
// From the middle of the hidden card to the next betting spot: half a card, a whole card, and one and a half gaps.
const CARDS_TO_NEXT_BET_SPOT = 1.5;
const MINIMUM_BETTING_CARD_SIZE_PIXELS = 72;
// A round betting spot stands in this gap and leaves the years beside it free.
export const PHONE_BETTING_GAP_PIXELS = 20;
// One card and the hidden card fit on a phone at their full size. A longer row does not.
const MINIMUM_CARDS_OF_WIDE_PHONE_ROW = 2;

const FONT_SEARCH_PRECISION_PIXELS = 0.25;

export function computeGameplayCardSize(viewportWidth: number, viewportHeight: number = Number.POSITIVE_INFINITY): number {
  const heightLimit = Math.max(PHONE_CARD_SIZE_PIXELS, Math.round(viewportHeight * CARD_SIZE_MAXIMUM_HEIGHT_RATIO));
  return Math.min(cardSizeForWidth(viewportWidth), heightLimit);
}

export function needsBettingRoom(isPhone: boolean, isLocked: boolean, cardCount: number): boolean {
  return isPhone && isLocked && cardCount >= MINIMUM_CARDS_OF_WIDE_PHONE_ROW;
}

// While players bet on a phone, the hidden card stands in the middle. Smaller cards keep the next spots on the screen.
export function computeBettingCardSize(viewportWidth: number, cardSizePixels: number): number {
  const roomBesideMiddle = viewportWidth / 2 - BET_SPOT_ROOM_PIXELS;
  const largestSize = roomBesideMiddle / CARDS_TO_NEXT_BET_SPOT - PHONE_BETTING_GAP_PIXELS;
  return Math.min(cardSizePixels, Math.max(MINIMUM_BETTING_CARD_SIZE_PIXELS, Math.floor(largestSize)));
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
