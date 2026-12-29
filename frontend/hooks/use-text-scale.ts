"use client";

import { useCallback, useState, type RefCallback } from "react";

export const TEXT_PROBE_SIZE_PIXELS = 100;
const NORMAL_TEXT_SCALE = 1;
const TEXT_SCALE_STEPS_PER_UNIT = 20;

export function textScaleFromProbeHeight(probeHeightPixels: number): number {
  if (probeHeightPixels <= 0) return NORMAL_TEXT_SCALE;
  const roundedScale = Math.round((probeHeightPixels / TEXT_PROBE_SIZE_PIXELS) * TEXT_SCALE_STEPS_PER_UNIT) / TEXT_SCALE_STEPS_PER_UNIT;
  return Math.max(NORMAL_TEXT_SCALE, roundedScale);
}

// A browser that enlarges only the text leaves the window size as it is. A hidden line of text
// with a known size shows how much larger the text is drawn.
export function useTextScale(): { probeReference: RefCallback<HTMLElement>; textScale: number } {
  const [textScale, setTextScale] = useState(NORMAL_TEXT_SCALE);

  // The probe mounts after the page has loaded its data, so the measuring starts with the element.
  const probeReference = useCallback((probe: HTMLElement | null) => {
    if (!probe) return;
    const measure = () => setTextScale(textScaleFromProbeHeight(probe.offsetHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(probe);
    return () => observer.disconnect();
  }, []);

  return { probeReference, textScale };
}
