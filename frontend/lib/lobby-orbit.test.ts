import { describe, expect, it } from "vitest";

import { COMPACT_SEAT, NARROW_SEAT, REGULAR_SEAT, computeLobbyOrbit, orbitPath, seatFraction, seatRectangles, type LobbyOrbit, type Rectangle } from "./lobby-orbit";

const SEAT_COUNTS = [2, 3, 4, 5, 6, 7, 8, 16];
const POSITION_SAMPLES = 360;

function centredRectangle(width: number, top: number, bottom: number, stageWidth: number): Rectangle {
  return { left: stageWidth / 2 - width / 2, right: stageWidth / 2 + width / 2, top, bottom };
}

// The controls of the desktop and tablet lobby as laid out in the mockups.
function lobbyControls(width: number, height: number, codeWidth = width < 900 ? 300 : 320): Rectangle[] {
  const middle = height / 2;
  return [
    centredRectangle(200, middle - 150, middle - 134, width),
    centredRectangle(codeWidth, middle - 114, middle - 10, width),
    centredRectangle(315, middle + 26, middle + 60, width),
    centredRectangle(200, middle + 100, middle + 148, width),
    { left: width - 240, right: width - 24, top: 24, bottom: 70 },
    { left: width - 204, right: width - 58, top: 78, bottom: 94 },
    { left: width - 170, right: width - 24, top: height - 68, bottom: height - 24 },
    { left: 24, right: 110, top: 24, bottom: 44 },
  ];
}

function overlaps(first: Rectangle, second: Rectangle): boolean {
  return first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top;
}

function collisions(width: number, height: number, orbit: LobbyOrbit): number {
  return Array.from({ length: POSITION_SAMPLES }, (_, sample) => (sample / POSITION_SAMPLES) * 2 * Math.PI).filter((angle) => {
    const parts = seatRectangles(width / 2 + orbit.radiusX * Math.cos(angle), height / 2 + orbit.radiusY * Math.sin(angle), orbit.seat);
    return parts.some((part) => part.left < 0 || part.right > width || part.top < 0 || part.bottom > height
      || lobbyControls(width, height).some((control) => overlaps(part, control)));
  }).length;
}

describe("computeLobbyOrbit", () => {
  it.each([
    { name: "1440x900 desktop", width: 1288, height: 900, radiusX: 460, radiusY: 300 },
    { name: "1920x1080 desktop", width: 1768, height: 1080, radiusX: 460, radiusY: 300 },
    { name: "768x1024 tablet", width: 616, height: 1024, radiusX: 248, radiusY: 370 },
  ])("uses the approved ellipse on a $name", ({ width, height, radiusX, radiusY }) => {
    const orbit = computeLobbyOrbit({ width, height, seatCount: 8, obstacles: lobbyControls(width, height) });

    expect(orbit).toEqual({ radiusX, radiusY, seat: REGULAR_SEAT });
  });

  it.each(SEAT_COUNTS)("keeps %i seats clear of every control for the whole turn at 1280x720", (seatCount) => {
    const orbit = computeLobbyOrbit({ width: 1128, height: 720, seatCount, obstacles: lobbyControls(1128, 720) });

    expect(orbit).not.toBeNull();
    expect(collisions(1128, 720, orbit!)).toBe(0);
  });

  it("shortens the names on a tablet with a wide join code", () => {
    const orbit = computeLobbyOrbit({ width: 616, height: 958, seatCount: 8, obstacles: lobbyControls(616, 958, 335) });

    expect(orbit?.seat).toEqual(NARROW_SEAT);
  });

  it("shrinks the avatars in a short window", () => {
    const orbit = computeLobbyOrbit({ width: 1128, height: 600, seatCount: 8, obstacles: lobbyControls(1128, 600) });

    expect(orbit?.seat).toEqual(COMPACT_SEAT);
    expect(collisions(1128, 600, orbit!)).toBe(0);
  });

  it("gives up when no ellipse fits", () => {
    expect(computeLobbyOrbit({ width: 692, height: 390, seatCount: 8, obstacles: lobbyControls(692, 390) })).toBeNull();
  });
});

describe("orbit path and seat positions", () => {
  it("draws a closed ellipse from the rightmost point", () => {
    expect(orbitPath(1000, 800, { radiusX: 400, radiusY: 300, seat: REGULAR_SEAT }))
      .toBe("M 900 400 A 400 300 0 1 1 100 400 A 400 300 0 1 1 900 400 Z");
  });

  it("starts top left and spaces the rest evenly", () => {
    expect([0, 1, 2, 3].map((seatIndex) => seatFraction(seatIndex, 4))).toEqual([0.625, 0.875, 0.125, 0.375]);
    expect([0, 1].map((seatIndex) => seatFraction(seatIndex, 2))).toEqual([0.625, 0.125]);
  });
});
