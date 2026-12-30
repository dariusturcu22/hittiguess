"use client";

import { useEffect, useRef } from "react";

import { REDUCED_MOTION_MEDIA_QUERY } from "@/hooks/use-prefers-reduced-motion";

const LEAVE_MILLISECONDS = 260;
// The row is invisible at this point, and the rest of the time moves the rows under it up.
const FADE_END_OFFSET = 0.5;
const LEAVE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
const NO_SPACE = "0px";

/** How long a removed row stays on the page. Zero under reduced motion. */
export function rowLeaveMilliseconds(): number {
  return window.matchMedia?.(REDUCED_MOTION_MEDIA_QUERY)?.matches ? 0 : LEAVE_MILLISECONDS;
}

/** Fades a row and then closes its space. The owner removes the row after `rowLeaveMilliseconds`. */
export function useRowLeave<RowElement extends HTMLElement>(isLeaving: boolean) {
  const rowRef = useRef<RowElement>(null);

  useEffect(() => {
    const row = rowRef.current;
    if (!isLeaving || !row || typeof row.animate !== "function") return;
    const { height, paddingTop, paddingBottom, borderTopWidth } = getComputedStyle(row);
    const listGap = row.parentElement ? parseFloat(getComputedStyle(row.parentElement).rowGap) || 0 : 0;
    const open = { height, minHeight: NO_SPACE, paddingTop, paddingBottom, borderTopWidth, marginBottom: NO_SPACE, overflow: "hidden" };
    const animation = row.animate(
      [
        { ...open, opacity: 1 },
        { ...open, opacity: 0, offset: FADE_END_OFFSET },
        { height: NO_SPACE, minHeight: NO_SPACE, paddingTop: NO_SPACE, paddingBottom: NO_SPACE, borderTopWidth: NO_SPACE, marginBottom: `${-listGap}px`, overflow: "hidden", opacity: 0 },
      ],
      { duration: rowLeaveMilliseconds(), easing: LEAVE_EASING, fill: "forwards" },
    );
    return () => animation.cancel();
  }, [isLeaving]);

  return rowRef;
}
