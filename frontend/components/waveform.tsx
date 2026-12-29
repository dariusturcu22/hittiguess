"use client";

import { useEffect, useRef } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { SILENCE_FLOOR_LEVEL, type AudioLevelsSource } from "@/hooks/use-audio-levels";

// All sizes are percentages of the drawing height, so the bars keep their shape at every size.
const DRAWING_HEIGHT = 100;
const RESTING_BAR_HEIGHTS = [40, 85, 60, 100, 50];
const QUIET_BAR_HEIGHT = 22;
const LOUD_BAR_RANGE = 78;
const CARD_BAR_WIDTH = 13.5;
const CARD_BAR_GAP = 9.6;
const CALM_BAR_DELAY_SECONDS = 0.45;

function barEdges(barHeight: number, barWidth: number): { top: number; bottom: number } {
  // Round line caps add half a width at each end.
  const halfLength = Math.max(0, barHeight - barWidth) / 2;
  return { top: DRAWING_HEIGHT / 2 - halfLength, bottom: DRAWING_HEIGHT / 2 + halfLength };
}

function drawBars(drawing: SVGSVGElement, barHeights: number[], barWidth: number) {
  Array.from(drawing.children).forEach((bar, barIndex) => {
    const { top, bottom } = barEdges(barHeights.at(barIndex) ?? QUIET_BAR_HEIGHT, barWidth);
    bar.setAttribute("y1", String(top));
    bar.setAttribute("y2", String(bottom));
  });
}

interface WaveformProps {
  levelsSource?: AudioLevelsSource;
  // Bars move gently while no sound level is known. A logo that must stay still turns this off.
  isCalmMotionOn?: boolean;
  barWidth?: number;
  barGap?: number;
  className?: string;
}

// The one drawing of the sound bars: on every hidden card and in the logo. Sound levels change
// the bars directly, so no React render runs per audio frame.
export function Waveform({ levelsSource, isCalmMotionOn = true, barWidth = CARD_BAR_WIDTH, barGap = CARD_BAR_GAP, className = "" }: WaveformProps) {
  const drawingReference = useRef<SVGSVGElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const drawingWidth = RESTING_BAR_HEIGHTS.length * barWidth + (RESTING_BAR_HEIGHTS.length - 1) * barGap;

  useEffect(() => {
    const drawing = drawingReference.current;
    if (!drawing || !levelsSource || prefersReducedMotion) return;
    let isResting = true;
    const redraw = () => {
      const levels = levelsSource.getLevels();
      const isSilent = !levels.some((level) => level > SILENCE_FLOOR_LEVEL);
      if (isSilent && isResting) return;
      if (isSilent !== isResting) drawing.toggleAttribute("data-live", !isSilent);
      isResting = isSilent;
      drawBars(drawing, isSilent ? RESTING_BAR_HEIGHTS : levels.map((level) => QUIET_BAR_HEIGHT + Math.min(1, Math.max(0, level)) * LOUD_BAR_RANGE), barWidth);
    };
    redraw();
    const unsubscribe = levelsSource.subscribe(redraw);
    return () => {
      unsubscribe();
      drawing.removeAttribute("data-live");
      drawBars(drawing, RESTING_BAR_HEIGHTS, barWidth);
    };
  }, [barWidth, levelsSource, prefersReducedMotion]);

  return <svg ref={drawingReference} data-waveform="" viewBox={`0 0 ${drawingWidth} ${DRAWING_HEIGHT}`} aria-hidden="true" className={`block shrink-0 overflow-visible ${className}`}>
    {RESTING_BAR_HEIGHTS.map((barHeight, barIndex) => {
      const { top, bottom } = barEdges(barHeight, barWidth);
      const barCenter = barIndex * (barWidth + barGap) + barWidth / 2;
      return <line
        key={barIndex}
        x1={barCenter}
        x2={barCenter}
        y1={top}
        y2={bottom}
        stroke="currentColor"
        strokeWidth={barWidth}
        strokeLinecap="round"
        className={isCalmMotionOn && !prefersReducedMotion ? "waveform-calm-bar" : undefined}
        style={isCalmMotionOn ? { animationDelay: `-${(barIndex * CALM_BAR_DELAY_SECONDS).toFixed(2)}s` } : undefined}
      />;
    })}
  </svg>;
}
