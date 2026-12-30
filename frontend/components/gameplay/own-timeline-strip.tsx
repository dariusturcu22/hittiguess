import type { CSSProperties } from "react";

import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import { cardColor, CARD_TEXT_COLOR } from "./song-card";

export const SINGLE_ROW_MAXIMUM_CARDS = 12;
const SINGLE_ROW_CARD_SIZE_PIXELS = 42;
const DOUBLE_ROW_CARD_SIZE_PIXELS = 19;
const CARD_GAP_PIXELS = 4;
const WIDE_SINGLE_ROW_MAXIMUM_CARDS = 14;
const WIDE_CARD_SIZE_PIXELS = 52;
const WIDE_DOUBLE_ROW_CARD_SIZE_PIXELS = 24;
const WIDE_CARD_GAP_PIXELS = 6;
const WIDE_MINIMUM_WIDTH_PIXELS = 150;
// The year's size as a share of the card side, and the smallest size that stays readable.
const YEAR_FONT_SIZE_RATIO = 0.27;
const MINIMUM_YEAR_FONT_SIZE_PIXELS = 5;

export function stripColumnCount(cardCount: number, singleRowMaximumCards = SINGLE_ROW_MAXIMUM_CARDS): number {
  return cardCount <= singleRowMaximumCards ? cardCount : Math.ceil(cardCount / 2);
}

// The viewer's own cards in miniature. The height never changes, so the screen around it stays still.
export function OwnTimelineStrip({ cards, targetCardCount, isWide = false }: { cards: PlayerCardDTO[]; targetCardCount: number; isWide?: boolean }) {
  const singleRowMaximumCards = isWide ? WIDE_SINGLE_ROW_MAXIMUM_CARDS : SINGLE_ROW_MAXIMUM_CARDS;
  const rowHeight = isWide ? WIDE_CARD_SIZE_PIXELS : SINGLE_ROW_CARD_SIZE_PIXELS;
  const cardGap = isWide ? WIDE_CARD_GAP_PIXELS : CARD_GAP_PIXELS;
  const columnCount = Math.max(1, stripColumnCount(cards.length, singleRowMaximumCards));
  const doubleRowCardSize = isWide ? WIDE_DOUBLE_ROW_CARD_SIZE_PIXELS : DOUBLE_ROW_CARD_SIZE_PIXELS;
  const maximumSize = cards.length <= singleRowMaximumCards ? rowHeight : doubleRowCardSize;
  const fittingSize = `calc((100cqw - ${(columnCount - 1) * cardGap}px) / ${columnCount})`;
  const gridStyle = {
    "--strip-card-size": `min(${maximumSize}px, ${fittingSize})`,
    gridTemplateColumns: `repeat(${columnCount}, var(--strip-card-size))`,
    gap: `${cardGap}px`,
    height: `${rowHeight}px`,
  } as CSSProperties;
  const wideWidth = Math.max(WIDE_MINIMUM_WIDTH_PIXELS, columnCount * maximumSize + (columnCount - 1) * cardGap);
  return <section aria-label="Your timeline" className="w-full max-w-full text-left [container-type:inline-size]" style={isWide ? { width: `${wideWidth}px` } : undefined}>
    <div className={`mb-1 flex items-center justify-between gap-3 font-semibold ${isWide ? "text-[13px] leading-5" : "text-[11px] leading-4"}`}>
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
