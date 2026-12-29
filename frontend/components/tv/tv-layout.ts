const MAXIMUM_ROWS = 3;
// A timeline reads best on one line, so another row must make the cards clearly larger.
const WORTHWHILE_GROWTH = 1.2;

export interface TimelineSpace {
  itemCount: number;
  width: number;
  height: number;
  /** Space between two cards. A betting spot sits in it. */
  gap: number;
  rowGap: number;
  /** Space that only the last row needs, after its last card. */
  trailingWidth?: number;
  /** Width that a timeline on one line gives back. */
  singleRowSparedWidth?: number;
  maximumCardSize: number;
}

export interface TimelineLayout {
  cardSize: number;
  cardsPerRow: number;
  rowCount: number;
}

// Tries one, two and three rows and keeps the largest card, with a preference for fewer rows.
export function largestCardLayout({ itemCount, width, height, gap, rowGap, trailingWidth = 0, singleRowSparedWidth = 0, maximumCardSize }: TimelineSpace): TimelineLayout {
  let best: TimelineLayout = { cardSize: 0, cardsPerRow: Math.max(1, itemCount), rowCount: 1 };
  for (let rowCount = 1; rowCount <= Math.min(MAXIMUM_ROWS, Math.max(1, itemCount)); rowCount += 1) {
    const cardsPerRow = Math.max(1, Math.ceil(itemCount / rowCount));
    const sparedWidth = rowCount === 1 ? singleRowSparedWidth : 0;
    const sizeForWidth = (width - trailingWidth + sparedWidth) / cardsPerRow - gap;
    const sizeForHeight = (height - (rowCount - 1) * rowGap) / rowCount;
    const cardSize = Math.floor(Math.min(maximumCardSize, sizeForWidth, sizeForHeight));
    if (cardSize > best.cardSize * WORTHWHILE_GROWTH) best = { cardSize, cardsPerRow, rowCount };
  }
  return best;
}

const TV_DESIGN_WIDTH = 1920;
const TV_DESIGN_HEIGHT = 1080;

/** One unit of the 1920 by 1080 drawing in pixels of this screen. */
export function tvUnit(screenWidth: number, screenHeight: number): number {
  return Math.min(screenWidth / TV_DESIGN_WIDTH, screenHeight / TV_DESIGN_HEIGHT);
}
