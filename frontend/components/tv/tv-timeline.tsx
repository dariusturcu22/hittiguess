"use client";

import { HIDDEN_CARD_MARK } from "@/lib/song-card-design";
import { useRef, type CSSProperties } from "react";

import { SongCard } from "@/components/gameplay/song-card";
import { ResultAvatar } from "@/components/results/result-avatar";
import { useElementSize } from "@/hooks/use-element-size";
import { useMovingItems } from "@/hooks/use-moving-items";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { largestCardLayout } from "./tv-layout";
import { FALLBACK_PLAYER_NAME, type TvGap, type TvPlayer, type TvTimelineModel } from "./tv-model";
import { useTvUnit } from "./tv-stage";
import styles from "./tv.module.css";

const MAXIMUM_CARD_UNITS = 300;
const ROW_GAP_UNITS = 26;
const FEW_ITEMS = 7;
const FEW_ITEMS_GAP_UNITS = 30;
const GAP_UNITS = 22;
const FEW_ITEMS_BET_GAP_UNITS = 96;
const BET_GAP_UNITS = 74;
// The two gaps beside the hidden card take no bet, so one line keeps them narrow.
const NARROW_BLANK_GAP_UNITS = 36;
const BLANK_GAP_COUNT = 2;
const FEW_ITEMS_BETTOR_UNITS = 76;
const BETTOR_UNITS = 64;
// Keeps the shadow of a card inside its area.
const SHADOW_UNITS = 6;
const SOUND_BAR_HEIGHTS = ["26%", "46%", "34%", "54%", "30%"];

function HiddenCard({ isPlacing, isLocked }: { isPlacing: boolean; isLocked: boolean }) {
  return (
    <div role="img" aria-label="Hidden card" data-hidden-card="" data-placing={isPlacing} className={styles.hiddenCard}>
      {isLocked
        ? <span aria-hidden="true" className={styles.question}>{HIDDEN_CARD_MARK}</span>
        : SOUND_BAR_HEIGHTS.map((height) => <span key={height} aria-hidden="true" className={styles.bar} style={{ height }} />)}
    </div>
  );
}

function BettingSpot({ kind, bettor, pictureUnits }: { kind: TvGap; bettor: TvPlayer | undefined; pictureUnits: number }) {
  return (
    <span data-gap="" data-kind={kind} className={styles.gap}>
      {kind === "bet" ? (
        <>
          <ResultAvatar
            row={bettor ?? { name: FALLBACK_PLAYER_NAME, colorIndex: 0 }}
            className={`${styles.picture} ${styles.bettor}`}
            style={{ "--picture": pictureUnits } as CSSProperties}
          />
          <span className="sr-only">Bet by {bettor?.name ?? FALLBACK_PLAYER_NAME}</span>
        </>
      ) : null}
    </span>
  );
}

interface TvTimelineProps {
  timeline: TvTimelineModel;
  players: TvPlayer[];
  isBetting: boolean;
  isPlacing: boolean;
  isLocked: boolean;
}

export function TvTimeline({ timeline, players, isBetting, isPlacing, isLocked }: TvTimelineProps) {
  const unit = useTvUnit();
  const [areaReference, areaSize] = useElementSize();
  const trackReference = useRef<HTMLOListElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  useMovingItems(trackReference, !prefersReducedMotion);

  const itemCount = timeline.items.length;
  const hasFewItems = itemCount <= FEW_ITEMS;
  const gapUnits = isBetting
    ? (hasFewItems ? FEW_ITEMS_BET_GAP_UNITS : BET_GAP_UNITS)
    : (hasFewItems ? FEW_ITEMS_GAP_UNITS : GAP_UNITS);
  const gap = gapUnits * unit;
  const rowGap = ROW_GAP_UNITS * unit;
  const layout = largestCardLayout({
    itemCount,
    width: areaSize?.width ?? 0,
    height: (areaSize?.height ?? 0) - SHADOW_UNITS * unit,
    gap,
    rowGap,
    trailingWidth: isBetting ? gap : 0,
    singleRowSparedWidth: isBetting && hasFewItems ? BLANK_GAP_COUNT * (gapUnits - NARROW_BLANK_GAP_UNITS) * unit : 0,
    maximumCardSize: MAXIMUM_CARD_UNITS * unit,
  });
  const { cardSize, cardsPerRow, rowCount } = layout;
  const blankGap = isBetting && hasFewItems && rowCount === 1 ? NARROW_BLANK_GAP_UNITS * unit : gap;
  const trackWidth = isBetting
    ? cardsPerRow * (cardSize + gap) + gap
    : cardsPerRow * (cardSize + gap) - gap;
  const pictureUnits = hasFewItems ? FEW_ITEMS_BETTOR_UNITS : BETTOR_UNITS;
  const playerById = (playerId: number | undefined) => players.find((player) => player.id === playerId);

  return (
    <div ref={areaReference} className={styles.cards}>
      {cardSize > 0 ? (
        <ol
          ref={trackReference}
          aria-label="Timeline"
          data-rows={rowCount}
          data-card-size={cardSize}
          className={styles.track}
          style={{ "--card-size": `${cardSize}px`, "--gap-size": `${gap}px`, "--blank-gap-size": `${blankGap}px`, width: Math.ceil(trackWidth) + 1, columnGap: isBetting ? 0 : gap, rowGap } as CSSProperties}
        >
          {timeline.items.map((item, itemIndex) => (
            <li key={item.key} data-moving-key={item.key} className={styles.item}>
              {isBetting ? <BettingSpot kind={item.gap} bettor={playerById(item.bettorId)} pictureUnits={pictureUnits} /> : null}
              <div className={styles.card}>
                {item.card
                  ? <SongCard artist={item.card.artist} title={item.card.title} year={item.card.releaseYear} color={item.card.color} />
                  : <HiddenCard isPlacing={isPlacing} isLocked={isLocked} />}
              </div>
              {isBetting && itemIndex === itemCount - 1
                ? <BettingSpot kind={timeline.trailingGap} bettor={playerById(timeline.trailingBettorId)} pictureUnits={pictureUnits} />
                : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
