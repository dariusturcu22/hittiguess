"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

const MOVE_DURATION_MILLISECONDS = 320;
const MOVE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
const MOVING_KEY_ATTRIBUTE = "data-moving-key";

interface Point {
  left: number;
  top: number;
}

function currentOffset(element: HTMLElement): Point {
  const { transform } = window.getComputedStyle(element);
  if (!transform || transform === "none" || typeof DOMMatrixReadOnly === "undefined") return { left: 0, top: 0 };
  const matrix = new DOMMatrixReadOnly(transform);
  return { left: matrix.m41, top: matrix.m42 };
}

// Children with a moving key glide from their old place to the new one. A move that is still
// running continues from where the item is on the screen.
export function useMovingItems(container: RefObject<HTMLElement | null>, isEnabled: boolean): void {
  const placesReference = useRef(new Map<string, Point>());

  useLayoutEffect(() => {
    const places = new Map<string, Point>();
    for (const element of container.current?.querySelectorAll<HTMLElement>(`[${MOVING_KEY_ATTRIBUTE}]`) ?? []) {
      const key = element.getAttribute(MOVING_KEY_ATTRIBUTE) ?? "";
      const place = { left: element.offsetLeft, top: element.offsetTop };
      const previousPlace = placesReference.current.get(key);
      places.set(key, place);
      if (!isEnabled || !previousPlace || typeof element.animate !== "function") continue;
      if (previousPlace.left === place.left && previousPlace.top === place.top) continue;
      const offset = currentOffset(element);
      const left = previousPlace.left + offset.left - place.left;
      const top = previousPlace.top + offset.top - place.top;
      element.getAnimations?.().forEach((animation) => animation.cancel());
      element.animate(
        [{ transform: `translate(${left}px, ${top}px)` }, { transform: "translate(0, 0)" }],
        { duration: MOVE_DURATION_MILLISECONDS, easing: MOVE_EASING },
      );
    }
    placesReference.current = places;
  });
}
