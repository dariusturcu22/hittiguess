import { describe, expect, it } from "vitest";

import { largestCardLayout, tvUnit } from "./tv-layout";

const SPACE = { width: 1768, height: 640, gap: 22, rowGap: 26, maximumCardSize: 300 };

describe("largestCardLayout", () => {
  it("keeps a short timeline on one line at the largest size", () => {
    expect(largestCardLayout({ ...SPACE, itemCount: 5 })).toEqual({ cardSize: 300, cardsPerRow: 5, rowCount: 1 });
  });

  it("uses more rows as the timeline grows", () => {
    expect(largestCardLayout({ ...SPACE, itemCount: 12 }).rowCount).toBe(2);
    expect(largestCardLayout({ ...SPACE, itemCount: 21 }).rowCount).toBe(3);
  });

  it.each(Array.from({ length: 24 }, (_, index) => index + 1))("fits %i cards inside the area", (itemCount) => {
    const { cardSize, cardsPerRow, rowCount } = largestCardLayout({ ...SPACE, itemCount });

    expect(cardsPerRow * rowCount).toBeGreaterThanOrEqual(itemCount);
    expect(cardsPerRow * (cardSize + SPACE.gap)).toBeLessThanOrEqual(SPACE.width);
    expect(rowCount * cardSize + (rowCount - 1) * SPACE.rowGap).toBeLessThanOrEqual(SPACE.height);
    expect(cardSize).toBeGreaterThan(150);
  });

  it("shows no card before the area is measured", () => {
    expect(largestCardLayout({ ...SPACE, width: 0, height: 0, itemCount: 5 }).cardSize).toBe(0);
  });
});

describe("tvUnit", () => {
  it("follows the side of the screen that is short", () => {
    expect(tvUnit(1920, 1080)).toBe(1);
    expect(tvUnit(3840, 2160)).toBe(2);
    expect(tvUnit(1920, 540)).toBe(0.5);
    expect(tvUnit(960, 1080)).toBe(0.5);
  });
});
