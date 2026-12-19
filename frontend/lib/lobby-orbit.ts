// Geometry of the ellipse that the lobby seats travel. A seat visits every point of the ellipse,
// so the whole ellipse has to stay clear of the controls, not only the starting positions.

export interface Rectangle {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SeatSize {
  avatar: number;
  nameWidth: number;
}

export interface LobbyOrbit {
  radiusX: number;
  radiusY: number;
  seat: SeatSize;
}

export const REGULAR_SEAT: SeatSize = { avatar: 88, nameWidth: 120 };
// Shorter names leave room for a wide join code on a tablet.
export const NARROW_SEAT: SeatSize = { avatar: 88, nameWidth: 88 };
export const COMPACT_SEAT: SeatSize = { avatar: 64, nameWidth: 80 };

const PREFERRED_RADIUS_X = 460;
const LANDSCAPE_RADIUS_Y = 300;
const PORTRAIT_RADIUS_Y = 370;
const MINIMUM_RADIUS = 96;
const RADIUS_STEP = 6;
const SAMPLE_COUNT = 120;
const CLEARANCE = 2;
const AVATAR_RING = 5;
const CROWN_OVERHANG = 9;
const NAME_HEIGHT = 30;
const NEIGHBOUR_SPACING_FACTOR = 1.25;
// The first seat starts top left, the others follow clockwise.
const FIRST_SEAT_FRACTION = 0.625;

function intersects(first: Rectangle, second: Rectangle): boolean {
  return first.left < second.right + CLEARANCE && first.right > second.left - CLEARANCE
    && first.top < second.bottom + CLEARANCE && first.bottom > second.top - CLEARANCE;
}

export function seatRectangles(centerX: number, centerY: number, seat: SeatSize): Rectangle[] {
  const avatarRadius = seat.avatar / 2 + AVATAR_RING;
  return [
    { left: centerX - avatarRadius, right: centerX + avatarRadius, top: centerY - seat.avatar / 2 - CROWN_OVERHANG, bottom: centerY + avatarRadius },
    { left: centerX - seat.nameWidth / 2, right: centerX + seat.nameWidth / 2, top: centerY + avatarRadius, bottom: centerY + seat.avatar / 2 + NAME_HEIGHT },
  ];
}

function ellipsePerimeter(radiusX: number, radiusY: number): number {
  return Math.PI * (3 * (radiusX + radiusY) - Math.sqrt((3 * radiusX + radiusY) * (radiusX + 3 * radiusY)));
}

function isClear(centerX: number, centerY: number, radiusX: number, radiusY: number, seat: SeatSize, obstacles: Rectangle[]): boolean {
  return Array.from({ length: SAMPLE_COUNT }, (_, sampleIndex) => (sampleIndex / SAMPLE_COUNT) * 2 * Math.PI)
    .every((angle) => seatRectangles(centerX + radiusX * Math.cos(angle), centerY + radiusY * Math.sin(angle), seat)
      .every((part) => obstacles.every((obstacle) => !intersects(part, obstacle))));
}

export interface LobbyStage {
  width: number;
  height: number;
  seatCount: number;
  obstacles: Rectangle[];
}

/** Returns null when no ellipse keeps the seats apart from each other and from the controls. */
export function computeLobbyOrbit({ width, height, seatCount, obstacles }: LobbyStage): LobbyOrbit | null {
  const preferredRadiusY = height > width ? PORTRAIT_RADIUS_Y : LANDSCAPE_RADIUS_Y;
  if (width <= 0 || height <= 0) return { radiusX: PREFERRED_RADIUS_X, radiusY: LANDSCAPE_RADIUS_Y, seat: REGULAR_SEAT };
  const centerX = width / 2;
  const centerY = height / 2;
  for (const seat of [REGULAR_SEAT, NARROW_SEAT, COMPACT_SEAT]) {
    const widestRadius = Math.min(PREFERRED_RADIUS_X, centerX - Math.max(seat.nameWidth, seat.avatar + 2 * AVATAR_RING) / 2);
    const tallestRadius = Math.min(preferredRadiusY, centerY - seat.avatar / 2 - NAME_HEIGHT - CLEARANCE);
    for (let radiusY = tallestRadius; radiusY >= MINIMUM_RADIUS; radiusY -= RADIUS_STEP) {
      for (let radiusX = widestRadius; radiusX >= MINIMUM_RADIUS; radiusX -= RADIUS_STEP) {
        const spacing = ellipsePerimeter(radiusX, radiusY) / Math.max(1, seatCount);
        if (spacing < seat.avatar * NEIGHBOUR_SPACING_FACTOR) break;
        if (isClear(centerX, centerY, radiusX, radiusY, seat, obstacles)) return { radiusX, radiusY, seat };
      }
    }
  }
  return null;
}

/** An SVG path that starts at the rightmost point and runs clockwise. */
export function orbitPath(width: number, height: number, orbit: LobbyOrbit): string {
  const centerX = width / 2;
  const centerY = height / 2;
  const { radiusX, radiusY } = orbit;
  const arc = `A ${radiusX} ${radiusY} 0 1 1`;
  return `M ${centerX + radiusX} ${centerY} ${arc} ${centerX - radiusX} ${centerY} ${arc} ${centerX + radiusX} ${centerY} Z`;
}

/** Share of the path length, so the seats stay evenly spaced along the ellipse. */
export function seatFraction(seatIndex: number, seatCount: number): number {
  return (FIRST_SEAT_FRACTION + seatIndex / Math.max(1, seatCount)) % 1;
}
