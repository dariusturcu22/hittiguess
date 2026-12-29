import { describe, expect, it } from "vitest";

import {
  computeBettingCardSize,
  computeDjTimelineCardSize,
  computeGameplayCardSize,
  computeHiddenCardSize,
  computeTimelineFade,
  computeTimelineGap,
  DESKTOP_CARD_SIZE_PIXELS,
  DESKTOP_HIDDEN_CARD_SIZE_PIXELS,
  DESKTOP_TIMELINE_FADE_PIXELS,
  DESKTOP_TIMELINE_GAP_PIXELS,
  fitFontSize,
  LARGE_CARD_SIZE_PIXELS,
  needsBettingRoom,
  PHONE_BETTING_GAP_PIXELS,
  PHONE_CARD_SIZE_PIXELS,
  PHONE_HIDDEN_CARD_SIZE_PIXELS,
  TABLET_CARD_SIZE_PIXELS,
  TABLET_HIDDEN_CARD_SIZE_PIXELS,
  TABLET_TIMELINE_FADE_PIXELS,
  TABLET_TIMELINE_GAP_PIXELS,
  timelineStartScrollLeft,
} from "./gameplay-layout";

const PHONE_WIDTH_PIXELS = 390;
const TABLET_WIDTH_PIXELS = 768;
const DESKTOP_WIDTH_PIXELS = 1440;
const WIDE_WIDTH_PIXELS = 1920;
const MAXIMUM_FONT_PIXELS = 16;
const MINIMUM_FONT_PIXELS = 6;
const LARGEST_FITTING_FONT_PIXELS = 11;
const PRECISION_PIXELS = 0.25;
const TRACK_CLIENT_WIDTH_PIXELS = 800;
const TRACK_SCROLL_WIDTH_PIXELS = 2000;

describe("computeGameplayCardSize", () => {
  it("keeps small cards on a phone", () => {
    expect(computeGameplayCardSize(PHONE_WIDTH_PIXELS)).toBe(PHONE_CARD_SIZE_PIXELS);
  });

  it("uses 168px cards on a tablet", () => {
    expect(computeGameplayCardSize(TABLET_WIDTH_PIXELS)).toBe(TABLET_CARD_SIZE_PIXELS);
  });

  it("uses 260px cards on a 1440px desktop", () => {
    expect(computeGameplayCardSize(DESKTOP_WIDTH_PIXELS)).toBe(DESKTOP_CARD_SIZE_PIXELS);
  });

  it("grows to 340px on larger screens", () => {
    expect(computeGameplayCardSize(WIDE_WIDTH_PIXELS)).toBe(LARGE_CARD_SIZE_PIXELS);
  });
});

describe("computeHiddenCardSize", () => {
  it("waits at 96px on a phone, 104px on a tablet and 112px on a desktop", () => {
    expect(computeHiddenCardSize(PHONE_WIDTH_PIXELS)).toBe(PHONE_HIDDEN_CARD_SIZE_PIXELS);
    expect(computeHiddenCardSize(TABLET_WIDTH_PIXELS)).toBe(TABLET_HIDDEN_CARD_SIZE_PIXELS);
    expect(computeHiddenCardSize(DESKTOP_WIDTH_PIXELS)).toBe(DESKTOP_HIDDEN_CARD_SIZE_PIXELS);
  });
});

describe("computeTimelineGap", () => {
  it("uses 10px gaps on a tablet and 12px on a desktop", () => {
    expect(computeTimelineGap(TABLET_WIDTH_PIXELS)).toBe(TABLET_TIMELINE_GAP_PIXELS);
    expect(computeTimelineGap(DESKTOP_WIDTH_PIXELS)).toBe(DESKTOP_TIMELINE_GAP_PIXELS);
  });
});

describe("computeTimelineFade", () => {
  it("uses 72px fades on a tablet and 110px on a desktop", () => {
    expect(computeTimelineFade(TABLET_WIDTH_PIXELS)).toBe(TABLET_TIMELINE_FADE_PIXELS);
    expect(computeTimelineFade(DESKTOP_WIDTH_PIXELS)).toBe(DESKTOP_TIMELINE_FADE_PIXELS);
  });
});

describe("timelineStartScrollLeft", () => {
  it("starts a long row in its middle", () => {
    expect(timelineStartScrollLeft(TRACK_SCROLL_WIDTH_PIXELS, TRACK_CLIENT_WIDTH_PIXELS)).toBe(
      (TRACK_SCROLL_WIDTH_PIXELS - TRACK_CLIENT_WIDTH_PIXELS) / 2,
    );
  });

  it("starts a row that fits at zero", () => {
    expect(timelineStartScrollLeft(TRACK_CLIENT_WIDTH_PIXELS, TRACK_SCROLL_WIDTH_PIXELS)).toBe(0);
  });
});

describe("fitFontSize", () => {
  it("returns the maximum when the text already fits", () => {
    expect(fitFontSize(MAXIMUM_FONT_PIXELS, MINIMUM_FONT_PIXELS, () => true)).toBe(MAXIMUM_FONT_PIXELS);
  });

  it("returns the largest size that still fits", () => {
    const size = fitFontSize(MAXIMUM_FONT_PIXELS, MINIMUM_FONT_PIXELS, (candidate) => candidate <= LARGEST_FITTING_FONT_PIXELS);

    expect(size).toBeLessThanOrEqual(LARGEST_FITTING_FONT_PIXELS);
    expect(size).toBeGreaterThan(LARGEST_FITTING_FONT_PIXELS - PRECISION_PIXELS);
  });

  it("falls back to the minimum when nothing fits", () => {
    expect(fitFontSize(MAXIMUM_FONT_PIXELS, MINIMUM_FONT_PIXELS, () => false)).toBe(MINIMUM_FONT_PIXELS);
  });
});

describe("card sizes on short windows", () => {
  it("shrinks a card to leave room for the rows above and below", () => {
    expect(computeGameplayCardSize(1366, 650)).toBe(241);
    expect(computeGameplayCardSize(1440, 900)).toBe(DESKTOP_CARD_SIZE_PIXELS);
    expect(computeGameplayCardSize(1440, 300)).toBe(PHONE_CARD_SIZE_PIXELS);
  });

  it("shrinks the DJ timeline only when the controls need the height", () => {
    expect(computeDjTimelineCardSize(900, DESKTOP_CARD_SIZE_PIXELS)).toBe(DESKTOP_CARD_SIZE_PIXELS);
    expect(computeDjTimelineCardSize(650, 241)).toBe(150);
    expect(computeDjTimelineCardSize(400, DESKTOP_CARD_SIZE_PIXELS)).toBe(PHONE_CARD_SIZE_PIXELS);
  });
});

describe("computeBettingCardSize", () => {
  const BET_SPOT_HALF_WIDTH_PIXELS = 22;

  it.each([360, 375, 393, 411, 430])("keeps the spot behind the next card on a %i px wide screen", (width) => {
    const cardSize = computeBettingCardSize(width, PHONE_CARD_SIZE_PIXELS);
    const spotDistance = 1.5 * (cardSize + PHONE_BETTING_GAP_PIXELS);
    expect(spotDistance + BET_SPOT_HALF_WIDTH_PIXELS).toBeLessThanOrEqual(width / 2);
    expect(cardSize).toBeGreaterThanOrEqual(80);
  });

  it("never makes a card larger", () => {
    expect(computeBettingCardSize(700, PHONE_CARD_SIZE_PIXELS)).toBe(PHONE_CARD_SIZE_PIXELS);
  });
});

describe("needsBettingRoom", () => {
  it("changes only a long row on a phone while players bet", () => {
    expect(needsBettingRoom(true, true, 2)).toBe(true);
    expect(needsBettingRoom(true, true, 1)).toBe(false);
    expect(needsBettingRoom(true, false, 5)).toBe(false);
    expect(needsBettingRoom(false, true, 5)).toBe(false);
  });
});
