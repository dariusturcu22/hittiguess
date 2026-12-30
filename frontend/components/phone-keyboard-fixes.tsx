"use client";

import { useEffect } from "react";

// Fields with the same value stay visible together.
const GROUP_ATTRIBUTE = "data-above-keyboard";
const TOLERANCE_PIXELS = 1;
const REDRAW_DELAYS_MILLISECONDS = [50, 400];

// Some browsers scroll only until the active field shows, so the keyboard can cover the field below it.
function showWholeGroup(viewport: VisualViewport) {
  const group = document.activeElement?.closest(`[${GROUP_ATTRIBUTE}]`)?.getAttribute(GROUP_ATTRIBUTE);
  if (!group) return;
  const lastField = Array.from(document.querySelectorAll(`[${GROUP_ATTRIBUTE}="${group}"]`)).at(-1);
  const visibleBottom = viewport.offsetTop + viewport.height;
  if (lastField && lastField.getBoundingClientRect().bottom > visibleBottom + TOLERANCE_PIXELS) lastField.scrollIntoView({ block: "end" });
}

// Firefox on Android leaves the area of a closed keyboard blank until the page scrolls, also when the position stays the same.
function redrawPage() {
  window.scrollTo(window.scrollX, window.scrollY);
}

/** Keeps text fields visible while the keyboard of a phone opens, and the whole page visible after it closes. */
export function PhoneKeyboardFixes() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let previousHeight = viewport.height;
    let redrawTimers: number[] = [];

    const handleResize = () => {
      const isGrowing = viewport.height > previousHeight;
      previousHeight = viewport.height;
      redrawTimers.forEach((timer) => window.clearTimeout(timer));
      redrawTimers = isGrowing ? REDRAW_DELAYS_MILLISECONDS.map((delay) => window.setTimeout(redrawPage, delay)) : [];
      if (!isGrowing) showWholeGroup(viewport);
    };
    viewport.addEventListener("resize", handleResize);
    return () => {
      viewport.removeEventListener("resize", handleResize);
      redrawTimers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  return null;
}
