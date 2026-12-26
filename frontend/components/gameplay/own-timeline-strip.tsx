import type { CSSProperties } from "react";

import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import { cardColor, CARD_TEXT_COLOR } from "./song-card";

export const SINGLE_ROW_MAXIMUM_CARDS = 12;
const SINGLE_ROW_CARD_SIZE_PIXELS = 42;
const DOUBLE_ROW_CARD_SIZE_PIXELS = 19;
const CARD_GAP_PIXELS = 4;
// The year's size as a share of the card side, and the smallest size that stays readable.
const YEAR_FONT_SIZE_RATIO = 0.22;
const MINIMUM_YEAR_FONT_SIZE_PIXELS = 5;

export function stripColumnCount(cardCount: number): number {
  return cardCount <= SINGLE_ROW_MAXIMUM_CARDS ? cardCount : Math.ceil(cardCount / 2);
}

// The viewer's own cards in miniature. The height never changes, so the screen around it stays still.
export function OwnTimelineStrip({ cards, targetCardCount }: { cards: PlayerCardDTO[]; targetCardCount: number }) {
  const columnCount = Math.max(1, stripColumnCount(cards.length));
  const maximumSize = cards.length <= SINGLE_ROW_MAXIMUM_CARDS ? SINGLE_ROW_CARD_SIZE_PIXELS : DOUBLE_ROW_CARD_SIZE_PIXELS;
  const fittingSize = `calc((100cqw - ${(columnCount - 1) * CARD_GAP_PIXELS}px) / ${columnCount})`;
  const gridStyle = {
    "--strip-card-size": `min(${maximumSize}px, ${fittingSize})`,
    gridTemplateColumns: `repeat(${columnCount}, var(--strip-card-size))`,
    gap: `${CARD_GAP_PIXELS}px`,
    height: `${SINGLE_ROW_CARD_SIZE_PIXELS}px`,
  } as CSSProperties;
  return <section aria-label="Your timeline" className="w-full text-left [container-type:inline-size]">
    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold leading-4">
      <span className="text-muted-foreground">Your timeline</span>
      <span className="tabular-nums text-peach-ink">{cards.length}/{targetCardCount}</span>
    </div>
    <ol className="grid content-center" style={gridStyle}>
      {cards.map((card, cardIndex) => <li
        key={card.songId ?? `index-${cardIndex}`}
        className="flex aspect-square items-center justify-center overflow-hidden rounded-[28%] border-2 border-background font-display leading-none shadow-[2px_2px_0_var(--shadow-color)]"
        style={{ background: cardColor(card.color), color: CARD_TEXT_COLOR, fontSize: `max(${MINIMUM_YEAR_FONT_SIZE_PIXELS}px, calc(var(--strip-card-size) * ${YEAR_FONT_SIZE_RATIO}))` }}
      >{card.releaseYear ?? "?"}</li>)}
    </ol>
  </section>;
}
