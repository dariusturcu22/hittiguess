import { describe, expect, it } from "vitest";

import { computeGameScreenLayout } from "./game-screen-layout";

const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 375, height: 667 };
const COMPUTER = { width: 1440, height: 900 };
const SMALL_COMPUTER = { width: 1280, height: 720 };
const DOUBLE_ZOOM = 2;
const LARGE_TEXT = 1.6;
const SMALLEST_HAND_SIZE_PIXELS = 60;

function zoomed({ width, height }: { width: number; height: number }, zoom: number) {
  return { width: Math.round(width / zoom), height: Math.round(height / zoom) };
}

describe("computeGameScreenLayout", () => {
  it("keeps the card sizes at the normal text size", () => {
    expect(computeGameScreenLayout(PHONE)).toMatchObject({ kind: "phone", cardSizePixels: 132, handSizePixels: 96 });
    expect(computeGameScreenLayout(COMPUTER)).toMatchObject({ kind: "wide", cardSizePixels: 260 });
  });

  it.each([PHONE, SMALL_PHONE, COMPUTER, SMALL_COMPUTER])("uses the compact screen at double zoom on $width x $height", (size) => {
    expect(computeGameScreenLayout(zoomed(size, DOUBLE_ZOOM)).kind).toBe("compact");
  });

  it("uses the compact screen for large text and grows the cards with the text", () => {
    const layout = computeGameScreenLayout({ ...PHONE, textScale: LARGE_TEXT });

    expect(layout.kind).toBe("compact");
    expect(layout.cardSizePixels).toBeGreaterThan(computeGameScreenLayout(PHONE).cardSizePixels);
  });

  it("makes the held card smaller on a short phone, so it stays under the clock", () => {
    const { handSizePixels } = computeGameScreenLayout(SMALL_PHONE);

    expect(handSizePixels).toBeLessThan(computeGameScreenLayout(PHONE).handSizePixels);
    expect(handSizePixels).toBeGreaterThanOrEqual(SMALLEST_HAND_SIZE_PIXELS);
  });

  it("gives the title its own row when the narrow header holds a name", () => {
    const narrowPhone = zoomed(PHONE, DOUBLE_ZOOM);

    expect(computeGameScreenLayout({ ...narrowPhone, isPlacing: true }).isStatusOnOwnRow).toBe(false);
    expect(computeGameScreenLayout({ ...narrowPhone, isPlacing: false }).isStatusOnOwnRow).toBe(true);
    expect(computeGameScreenLayout({ ...narrowPhone, isPlacing: true, hasVoiceButton: true }).isStatusOnOwnRow).toBe(true);
    expect(computeGameScreenLayout({ ...narrowPhone, isPlacing: true, isCardLocked: true }).isStatusOnOwnRow).toBe(true);
  });

  it("puts the guess fields in one row on a wide compact screen", () => {
    expect(computeGameScreenLayout(zoomed(COMPUTER, DOUBLE_ZOOM)).isStacked).toBe(false);
    expect(computeGameScreenLayout(zoomed(PHONE, DOUBLE_ZOOM)).isStacked).toBe(true);
  });

  it("leaves out the own timeline when it does not fit", () => {
    expect(computeGameScreenLayout({ ...zoomed(SMALL_COMPUTER, DOUBLE_ZOOM), isPlacing: false }).hasRoomForOwnStrip).toBe(false);
    expect(computeGameScreenLayout({ ...COMPUTER, isPlacing: false }).hasRoomForOwnStrip).toBe(true);
  });
});
