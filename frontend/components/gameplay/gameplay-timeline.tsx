"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject, type WheelEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import { cardTiltAwayFromGap, timelineEntries } from "@/lib/gameplay-round";
import { computeGameplayCardSize, computeTimelineFade, computeTimelineGap, DESKTOP_MINIMUM_WIDTH_PIXELS, needsBettingRoom, PHONE_BETTING_GAP_PIXELS, timelineStartScrollLeft } from "@/lib/gameplay-layout";
import type { GameLayoutKind } from "@/lib/game-screen-layout";
import { useMovingItems } from "@/hooks/use-moving-items";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { SongCard } from "./song-card";

const ARROW_STEP_VIEWPORT_RATIO = 0.8;
const FALLBACK_VIEWPORT_WIDTH_PIXELS = 1280;
// Room beside the first and the last card, so a card or a token can go there without touching the edge.
const END_ROOM_PIXELS = 44;
// An arrow shows only when a part of a card is hidden, not for the empty room at the end.
const HIDDEN_CARD_TOLERANCE_PIXELS = END_ROOM_PIXELS;
// Far enough to clear the card, near enough to stay whole on a 360 px screen.
const OUTER_BET_TARGET_SHIFT_PIXELS = 11;
const WIDE_CARD_GAP_PIXELS = 24;
const COMPACT_FADE_PIXELS = 20;
const FADE_START_VARIABLE = "--timeline-fade-start";
const FADE_END_VARIABLE = "--timeline-fade-end";
const EDGE_FADE = `linear-gradient(90deg, transparent, #000 var(${FADE_START_VARIABLE}, 0px), #000 calc(100% - var(${FADE_END_VARIABLE}, 0px)), transparent)`;
const ARROW_CLASSES = "game-press absolute top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[3px_3px_0_var(--shadow-color)] transition-opacity disabled:pointer-events-none disabled:opacity-0";
// The row keeps this margin on both sides, so the arrows stand beside the cards.
const ARROW_MARGIN_CLASSES: Record<GameLayoutKind, string> = { phone: "", wide: "mx-[68px]", compact: "min-[560px]:mx-14" };
// A finger moves the row itself, and an arrow would cover the year of a card there.
const ARROW_VISIBILITY_CLASSES: Record<GameLayoutKind, string> = { phone: "pointer-coarse:hidden", wide: "", compact: "max-[559px]:hidden" };
// A narrow compact screen has no margin for arrows. A bettor must reach far spots, so they stand below the row then.
const NARROW_ARROW_BELOW_CLASSES = "max-[559px]:static max-[559px]:translate-y-0";
// A short phone needs this height above the row, so the held card stays clear of the clock.
const PHONE_ROW_PADDING_CLASSES = "py-6 [@media(max-height:680px)]:pt-5 [@media(max-height:680px)]:pb-3";
const ROW_PADDING_CLASSES: Record<GameLayoutKind, string> = { phone: PHONE_ROW_PADDING_CLASSES, wide: "py-6", compact: "py-2.5" };

const TimelineSongCard = memo(SongCard);

function setTrackScrollLeft(track: HTMLDivElement, scrollLeft: number) {
  track.scrollLeft = scrollLeft;
}

function addTrackScrollLeft(track: HTMLDivElement, delta: number) {
  track.scrollLeft += delta;
}

export const TIMELINE_CARD_SELECTOR = "[data-timeline-card]";
export const TIMELINE_FOCUS_SELECTOR = "[data-timeline-focus]";

interface GameplayTimelineProps {
  cards: PlayerCardDTO[];
  slots: Map<number, ReactNode>;
  slotKeys?: Map<number, string>;
  floatingGapIndices?: Set<number>;
  tiltGapIndex?: number | null;
  focusKey?: string | null;
  isDimmed?: boolean;
  trackReference: RefObject<HTMLDivElement | null>;
  cardSizePixels?: number;
  isLockedStage?: boolean;
  isRevealStage?: boolean;
  layoutKind?: GameLayoutKind;
}

export function GameplayTimeline({ cards, slots, slotKeys, floatingGapIndices, tiltGapIndex = null, focusKey = null, isDimmed = false, trackReference, cardSizePixels, isLockedStage = false, isRevealStage = false, layoutKind = "phone" }: GameplayTimelineProps) {
  const [scrollState, setScrollState] = useState({ canScrollBack: false, canScrollForward: false });
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === "undefined" ? FALLBACK_VIEWPORT_WIDTH_PIXELS : window.innerWidth));
  const hasCenteredReference = useRef(false);
  const focusKeyReference = useRef(focusKey);
  const prefersReducedMotion = usePrefersReducedMotion();
  // The cards make room for a new card instead of jumping aside.
  useMovingItems(trackReference, !prefersReducedMotion);
  let gapPixels = computeTimelineGap(viewportWidth);
  if (needsBettingRoom(layoutKind === "phone", isLockedStage, cards.length)) gapPixels = PHONE_BETTING_GAP_PIXELS;
  else if (layoutKind === "wide" && viewportWidth >= DESKTOP_MINIMUM_WIDTH_PIXELS) gapPixels = WIDE_CARD_GAP_PIXELS;
  const fadePixels = layoutKind === "compact" ? COMPACT_FADE_PIXELS : computeTimelineFade(viewportWidth);
  const resolvedCardSizePixels = cardSizePixels ?? computeGameplayCardSize(viewportWidth);
  // A revealed card on a phone rises above the row, so the row grows by the same amount on both sides.
  const hasRaisedCard = isRevealStage && layoutKind === "phone";
  const rowPaddingClasses = isRevealStage && layoutKind === "compact" ? "py-5" : ROW_PADDING_CLASSES[layoutKind];

  useEffect(() => {
    function measureViewport() {
      setViewportWidth(window.innerWidth);
    }
    window.addEventListener("resize", measureViewport);
    return () => window.removeEventListener("resize", measureViewport);
  }, []);

  // The fade grows with the hidden part of the row, so it never lies on the first or the last card.
  const updateScrollState = useCallback(() => {
    const track = trackReference.current;
    if (!track) return;
    const hiddenBefore = track.scrollLeft;
    const hiddenAfter = track.scrollWidth - track.clientWidth - track.scrollLeft;
    track.style.setProperty(FADE_START_VARIABLE, `${Math.max(0, Math.min(fadePixels, hiddenBefore - END_ROOM_PIXELS))}px`);
    track.style.setProperty(FADE_END_VARIABLE, `${Math.max(0, Math.min(fadePixels, hiddenAfter - END_ROOM_PIXELS))}px`);
    const canScrollBack = hiddenBefore > HIDDEN_CARD_TOLERANCE_PIXELS;
    const canScrollForward = hiddenAfter > HIDDEN_CARD_TOLERANCE_PIXELS;
    setScrollState((previous) => (previous.canScrollBack === canScrollBack && previous.canScrollForward === canScrollForward ? previous : { canScrollBack, canScrollForward }));
  }, [fadePixels, trackReference]);

  const centerFocusedCard = useCallback((behavior: ScrollBehavior) => {
    const track = trackReference.current;
    const focusedElement = track?.querySelector(TIMELINE_FOCUS_SELECTOR);
    if (!track || !focusedElement || typeof track.scrollBy !== "function") return;
    const trackBounds = track.getBoundingClientRect();
    const focusedBounds = focusedElement.getBoundingClientRect();
    track.scrollBy({ left: focusedBounds.left + focusedBounds.width / 2 - trackBounds.left - trackBounds.width / 2, behavior });
  }, [trackReference]);

  useEffect(() => {
    const track = trackReference.current;
    if (!track) return;
    updateScrollState();
    const resizeObserver = new ResizeObserver(() => {
      updateScrollState();
      if (focusKeyReference.current) centerFocusedCard("instant");
    });
    resizeObserver.observe(track);
    // The row grows after the track when larger cards or bet columns arrive.
    if (track.firstElementChild) resizeObserver.observe(track.firstElementChild);
    return () => resizeObserver.disconnect();
  }, [centerFocusedCard, trackReference, updateScrollState]);

  useEffect(() => {
    updateScrollState();
  });

  // The first view of a row that does not fit opens in its middle.
  useLayoutEffect(() => {
    const track = trackReference.current;
    if (!track || hasCenteredReference.current) return;
    if (track.scrollWidth <= track.clientWidth) return;
    setTrackScrollLeft(track, timelineStartScrollLeft(track.scrollWidth, track.clientWidth));
    hasCenteredReference.current = true;
    updateScrollState();
  }, [trackReference, cards.length, updateScrollState]);

  useEffect(() => {
    focusKeyReference.current = focusKey;
    if (focusKey) centerFocusedCard(prefersReducedMotion ? "instant" : "smooth");
  }, [centerFocusedCard, focusKey, prefersReducedMotion]);

  // New card sizes and bet columns move the row, so the card in focus goes back to the middle.
  useEffect(() => {
    if (focusKeyReference.current) centerFocusedCard("instant");
  }, [centerFocusedCard, gapPixels, resolvedCardSizePixels]);

  const arrowPlaceClasses = layoutKind === "compact" && isLockedStage ? NARROW_ARROW_BELOW_CLASSES : ARROW_VISIBILITY_CLASSES[layoutKind];

  function scrollByCards(direction: number) {
    const track = trackReference.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth * ARROW_STEP_VIEWPORT_RATIO, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }

  function scrollWithWheel(event: WheelEvent<HTMLDivElement>) {
    const track = trackReference.current;
    if (!track) return;
    // The browser already scrolls a horizontal swipe, so only a vertical wheel is converted.
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    addTrackScrollLeft(track, event.deltaY);
  }

  return <div className="relative w-full">
    <div className={ARROW_MARGIN_CLASSES[layoutKind]}>
    <div ref={trackReference} data-timeline-track="" onScroll={updateScrollState} onWheel={scrollWithWheel} className={`w-full overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${hasRaisedCard ? "-my-8" : ""}`} style={{ maskImage: EDGE_FADE, WebkitMaskImage: EDGE_FADE }}>
      <div className={`mx-auto flex w-max items-center ${hasRaisedCard ? "py-14" : rowPaddingClasses} ${isDimmed ? "saturate-[0.55]" : ""}`} style={{ "--timeline-gap": `${gapPixels}px`, gap: `${gapPixels}px`, paddingLeft: `${END_ROOM_PIXELS}px`, paddingRight: `${END_ROOM_PIXELS}px` } as CSSProperties}>
        {timelineEntries(cards).map((entry) => {
          if (entry.kind === "gap") {
            const slot = slots.get(entry.gapIndex);
            if (!slot) return null;
            const gapKey = slotKeys?.get(entry.gapIndex) ?? `gap-${entry.gapIndex}`;
            if (floatingGapIndices?.has(entry.gapIndex)) {
              let outerShiftPixels = 0;
              if (isLockedStage && entry.gapIndex === 0) outerShiftPixels = -OUTER_BET_TARGET_SHIFT_PIXELS;
              else if (isLockedStage && entry.gapIndex === cards.length) outerShiftPixels = OUTER_BET_TARGET_SHIFT_PIXELS;
              return <div key={gapKey} className="relative z-10 flex w-0 shrink-0 items-center justify-center" style={{ marginLeft: -gapPixels / 2, marginRight: -gapPixels / 2 }}>
                <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center" style={outerShiftPixels ? { marginLeft: outerShiftPixels } : undefined}>{slot}</div>
              </div>;
            }
            return <div key={gapKey} className="flex shrink-0 items-center justify-center">{slot}</div>;
          }
          const tilt = tiltGapIndex === null ? null : cardTiltAwayFromGap(entry.cardIndex, tiltGapIndex, resolvedCardSizePixels, gapPixels);
          return <div key={`card-${entry.card.songId ?? `index-${entry.cardIndex}`}`} data-timeline-card="" data-moving-key={entry.card.songId ?? `index-${entry.cardIndex}`} className={`shrink-0 ${prefersReducedMotion ? "" : "transition-transform duration-[260ms] ease-(--ease-out)"}`} style={tilt ? { transform: `translateX(${tilt.shiftPixels}px) rotate(${tilt.rotateDegrees}deg)` } : undefined}>
            <TimelineSongCard artist={entry.card.artist} title={entry.card.title} year={entry.card.releaseYear} color={entry.card.color} />
          </div>;
        })}
      </div>
    </div>
    </div>
    {scrollState.canScrollBack || scrollState.canScrollForward ? <div className={isLockedStage && layoutKind === "compact" ? "max-[559px]:flex max-[559px]:justify-center max-[559px]:gap-6 max-[559px]:pt-1" : "contents"}>
      <button type="button" aria-label="View earlier timeline cards" disabled={!scrollState.canScrollBack} onClick={() => scrollByCards(-1)} className={`${ARROW_CLASSES} ${arrowPlaceClasses} left-2`}><ChevronLeft className="size-[18px]" strokeWidth={2.5} /></button>
      <button type="button" aria-label="View later timeline cards" disabled={!scrollState.canScrollForward} onClick={() => scrollByCards(1)} className={`${ARROW_CLASSES} ${arrowPlaceClasses} right-2`}><ChevronRight className="size-[18px]" strokeWidth={2.5} /></button>
    </div> : null}
  </div>;
}
