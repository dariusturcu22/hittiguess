"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject, type WheelEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import type { PlayerCardDTO } from "@/hooks/models/playerCardDTO";
import { cardTiltAwayFromGap, timelineEntries } from "@/lib/gameplay-round";
import { computeTimelineFade, computeTimelineGap, timelineStartScrollLeft } from "@/lib/gameplay-layout";
import { SongCard } from "./song-card";

const SCROLL_EDGE_TOLERANCE_PIXELS = 2;
const ARROW_STEP_VIEWPORT_RATIO = 0.8;
const FALLBACK_VIEWPORT_WIDTH_PIXELS = 1280;

export const TIMELINE_CARD_SELECTOR = "[data-timeline-card]";
export const TIMELINE_FOCUS_SELECTOR = "[data-timeline-focus]";

interface GameplayTimelineProps {
  cards: PlayerCardDTO[];
  slots: Map<number, ReactNode>;
  slotKeys?: Map<number, string>;
  tiltGapIndex?: number | null;
  focusKey?: string | null;
  isDimmed?: boolean;
  trackReference: RefObject<HTMLDivElement | null>;
}

export function GameplayTimeline({ cards, slots, slotKeys, tiltGapIndex = null, focusKey = null, isDimmed = false, trackReference }: GameplayTimelineProps) {
  const [scrollState, setScrollState] = useState({ canScrollBack: false, canScrollForward: false });
  const [viewportWidth, setViewportWidth] = useState(() => (typeof window === "undefined" ? FALLBACK_VIEWPORT_WIDTH_PIXELS : window.innerWidth));
  const hasCenteredReference = useRef(false);
  const gapPixels = computeTimelineGap(viewportWidth);
  const fadePixels = computeTimelineFade(viewportWidth);
  const edgeFade = `linear-gradient(90deg, transparent, #000 ${fadePixels}px, #000 calc(100% - ${fadePixels}px), transparent)`;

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
    setScrollState({
      canScrollBack: track.scrollLeft > SCROLL_EDGE_TOLERANCE_PIXELS,
      canScrollForward: track.scrollLeft + track.clientWidth < track.scrollWidth - SCROLL_EDGE_TOLERANCE_PIXELS,
    });
  }, [trackReference]);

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
    track.scrollLeft = timelineStartScrollLeft(track.scrollWidth, track.clientWidth);
    hasCenteredReference.current = true;
    updateScrollState();
  }, [trackReference, cards.length, updateScrollState]);

  useEffect(() => {
    if (!focusKey) return;
    trackReference.current?.querySelector(TIMELINE_FOCUS_SELECTOR)?.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [focusKey, trackReference]);

  function scrollByCards(direction: number) {
    const track = trackReference.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth * ARROW_STEP_VIEWPORT_RATIO, behavior: "smooth" });
  }

  function scrollWithWheel(event: WheelEvent<HTMLDivElement>) {
    const track = trackReference.current;
    if (!track) return;
    const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (delta === 0) return;
    track.scrollLeft += delta;
  }

  return <div className="relative w-full">
    <div ref={trackReference} data-timeline-track="" onScroll={updateScrollState} onWheel={scrollWithWheel} className="w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ maskImage: edgeFade, WebkitMaskImage: edgeFade }}>
      <div className={`mx-auto flex w-max items-center py-2 transition-[filter,opacity] duration-300 ${isDimmed ? "opacity-60 saturate-[0.55]" : ""}`} style={{ gap: `${gapPixels}px` }}>
        {timelineEntries(cards).map((entry) => {
          if (entry.kind === "gap") {
            const slot = slots.get(entry.gapIndex);
            return slot ? <div key={slotKeys?.get(entry.gapIndex) ?? `gap-${entry.gapIndex}`} className="flex shrink-0 items-center justify-center">{slot}</div> : null;
          }
          const tilt = tiltGapIndex === null ? null : cardTiltAwayFromGap(entry.cardIndex, tiltGapIndex);
          return <div key={`card-${entry.card.songId ?? `index-${entry.cardIndex}`}`} data-timeline-card="" className="shrink-0 transition-transform duration-300 ease-out" style={tilt ? { transform: `translateX(${tilt.shiftPixels}px) rotate(${tilt.rotateDegrees}deg)` } : undefined}>
            <SongCard artist={entry.card.artist} title={entry.card.title} year={entry.card.releaseYear} color={entry.card.color} />
          </div>;
        })}
      </div>
    </div>
    {scrollState.canScrollBack || scrollState.canScrollForward ? <>
      <button type="button" aria-label="View earlier timeline cards" disabled={!scrollState.canScrollBack} onClick={() => scrollByCards(-1)} className="absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[3px_3px_0_var(--shadow-color)] transition-opacity disabled:opacity-40"><ChevronLeft className="size-[18px]" strokeWidth={2.5} /></button>
      <button type="button" aria-label="View later timeline cards" disabled={!scrollState.canScrollForward} onClick={() => scrollByCards(1)} className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border bg-card text-card-foreground shadow-[3px_3px_0_var(--shadow-color)] transition-opacity disabled:opacity-40"><ChevronRight className="size-[18px]" strokeWidth={2.5} /></button>
    </> : null}
  </div>;
}
