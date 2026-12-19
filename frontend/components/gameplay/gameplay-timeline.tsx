"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject, type WheelEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import { cardTiltAwayFromGap, timelineEntries } from "@/lib/gameplay-round";
import { computeGameplayCardSize, computeTimelineFade, computeTimelineGap, timelineStartScrollLeft } from "@/lib/gameplay-layout";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { SongCard } from "./song-card";

const SCROLL_EDGE_TOLERANCE_PIXELS = 2;
const LOCKED_SCROLL_EDGE_TOLERANCE_PIXELS = 24;
const ARROW_STEP_VIEWPORT_RATIO = 0.8;
const FALLBACK_VIEWPORT_WIDTH_PIXELS = 1280;
const SWAY_DURATION_MILLISECONDS = [600, 700];
const GAP_CLICK_TARGET_HALF_WIDTH_PIXELS = 12;
// A locked row keeps room beside its end cards for a bet target, whose center sits outside the card.
const OUTER_BET_TARGET_ROOM_PIXELS = 38;
const OUTER_BET_TARGET_SHIFT_PIXELS = 16;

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
}

export function GameplayTimeline({ cards, slots, slotKeys, floatingGapIndices, tiltGapIndex = null, focusKey = null, isDimmed = false, trackReference, cardSizePixels, isLockedStage = false, isRevealStage = false }: GameplayTimelineProps) {
  const [scrollState, setScrollState] = useState({ canScrollBack: false, canScrollForward: false });
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === "undefined" ? FALLBACK_VIEWPORT_WIDTH_PIXELS : window.innerWidth));
  const hasCenteredReference = useRef(false);
  const prefersReducedMotion = usePrefersReducedMotion();
  const gapPixels = computeTimelineGap(viewportWidth);
  const fadePixels = computeTimelineFade(viewportWidth);
  const resolvedCardSizePixels = cardSizePixels ?? computeGameplayCardSize(viewportWidth);
  const edgePaddingPixels = (isLockedStage ? OUTER_BET_TARGET_ROOM_PIXELS : GAP_CLICK_TARGET_HALF_WIDTH_PIXELS) + gapPixels / 2;
  // Once the card is locked, a side with nothing beyond it stays clear so its bet target is not faded.
  const startFadePixels = isLockedStage && !scrollState.canScrollBack ? 0 : fadePixels;
  const endFadePixels = isLockedStage && !scrollState.canScrollForward ? 0 : fadePixels;
  const edgeFade = `linear-gradient(90deg, transparent, #000 ${startFadePixels}px, #000 calc(100% - ${endFadePixels}px), transparent)`;

  useEffect(() => {
    function measureViewport() {
      setViewportWidth(window.innerWidth);
    }
    window.addEventListener("resize", measureViewport);
    return () => window.removeEventListener("resize", measureViewport);
  }, []);

  const updateScrollState = useCallback(() => {
    const track = trackReference.current;
    if (!track) return;
    const edgeTolerancePixels = isLockedStage ? LOCKED_SCROLL_EDGE_TOLERANCE_PIXELS : SCROLL_EDGE_TOLERANCE_PIXELS;
    setScrollState({
      canScrollBack: track.scrollLeft > edgeTolerancePixels,
      canScrollForward: track.scrollLeft + track.clientWidth < track.scrollWidth - edgeTolerancePixels,
    });
  }, [trackReference, isLockedStage]);

  useEffect(() => {
    const track = trackReference.current;
    if (!track) return;
    updateScrollState();
    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(track);
    if (track.firstElementChild) resizeObserver.observe(track.firstElementChild);
    return () => resizeObserver.disconnect();
  }, [trackReference, updateScrollState, viewportWidth]);

  // The first view of a row that does not fit opens in its middle.
  useEffect(() => {
    const track = trackReference.current;
    if (!track || hasCenteredReference.current) return;
    if (track.scrollWidth <= track.clientWidth) return;
    setTrackScrollLeft(track, timelineStartScrollLeft(track.scrollWidth, track.clientWidth));
    hasCenteredReference.current = true;
    updateScrollState();
  }, [trackReference, cards.length, updateScrollState]);

  useEffect(() => {
    if (!focusKey) return;
    trackReference.current?.querySelector(TIMELINE_FOCUS_SELECTOR)?.scrollIntoView?.({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "nearest", inline: "center" });
  }, [focusKey, prefersReducedMotion, trackReference]);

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
    <div ref={trackReference} data-timeline-track="" onScroll={updateScrollState} onWheel={scrollWithWheel} className={`w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${isRevealStage ? "-my-8" : ""}`} style={{ maskImage: edgeFade, WebkitMaskImage: edgeFade }}>
      <div className={`mx-auto flex w-max items-center ${isRevealStage ? "py-14" : "py-6"} transition-[filter,opacity] duration-300 ${isDimmed ? "opacity-60 saturate-[0.55]" : ""}`} style={{ gap: `${gapPixels}px`, paddingLeft: `${edgePaddingPixels}px`, paddingRight: `${edgePaddingPixels}px` }}>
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
          const shouldSway = tilt !== null && !prefersReducedMotion;
          const swayStyle = shouldSway ? {
            animationDuration: `${SWAY_DURATION_MILLISECONDS[entry.cardIndex % SWAY_DURATION_MILLISECONDS.length]}ms`,
            animationDirection: entry.cardIndex % 2 === 0 ? "normal" as const : "reverse" as const,
          } : undefined;
          return <div key={`card-${entry.card.songId ?? `index-${entry.cardIndex}`}`} data-timeline-card="" className={`shrink-0 ${prefersReducedMotion ? "" : "transition-transform duration-300 ease-out"}`} style={tilt ? { transform: `translateX(${tilt.shiftPixels}px) rotate(${tilt.rotateDegrees}deg)` } : undefined}>
            <div className={shouldSway ? "gameplay-sway" : undefined} style={swayStyle}>
              <SongCard artist={entry.card.artist} title={entry.card.title} year={entry.card.releaseYear} color={entry.card.color} />
            </div>
          </div>;
        })}
      </div>
    </div>
    {scrollState.canScrollBack || scrollState.canScrollForward ? <>
      <button type="button" aria-label="View earlier timeline cards" disabled={!scrollState.canScrollBack} onClick={() => scrollByCards(-1)} className={`${isLockedStage && !scrollState.canScrollBack ? "invisible " : ""}absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[3px_3px_0_var(--shadow-color)] transition-opacity disabled:opacity-40`}><ChevronLeft className="size-[18px]" strokeWidth={2.5} /></button>
      <button type="button" aria-label="View later timeline cards" disabled={!scrollState.canScrollForward} onClick={() => scrollByCards(1)} className={`${isLockedStage && !scrollState.canScrollForward ? "invisible " : ""}absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[3px_3px_0_var(--shadow-color)] transition-opacity disabled:opacity-40`}><ChevronRight className="size-[18px]" strokeWidth={2.5} /></button>
    </> : null}
  </div>;
}
