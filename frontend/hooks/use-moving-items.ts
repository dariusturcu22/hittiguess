"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

const MOVE_DURATION_MILLISECONDS = 320;
const MOVE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
const MOVING_KEY_ATTRIBUTE = "data-moving-key";

interface Point {
  left: number;
  top: number;
}

// A filter or a transform turns a row into the parent that offsets count from. Adding the offsets up
// to the parent of the container gives the same place with and without one.
function placeOf(element: HTMLElement, container: HTMLElement): Point {
  const place = { left: 0, top: 0 };
  let current: Element | null = element;
  while (current instanceof HTMLElement && current !== container.offsetParent) {
    place.left += current.offsetLeft;
    place.top += current.offsetTop;
    current = current.offsetParent;
  }
  return place;
}

function currentTransform(element: HTMLElement): string {
  const { transform } = window.getComputedStyle(element);
  return transform && transform !== "none" ? ` ${transform}` : "";
}

// Children with a moving key glide from their old place to the new one. A move that is still
// running continues from where the item is on the screen. An item with its own shift or turn ends there.
export function useMovingItems(container: RefObject<HTMLElement | null>, isEnabled: boolean, keyAttribute = MOVING_KEY_ATTRIBUTE): void {
  const placesReference = useRef(new Map<string, Point>());

  useLayoutEffect(() => {
    const containerElement = container.current;
    if (!containerElement) return;
    const places = new Map<string, Point>();
    for (const element of containerElement.querySelectorAll<HTMLElement>(`[${keyAttribute}]`)) {
      const key = element.getAttribute(keyAttribute) ?? "";
      const place = placeOf(element, containerElement);
      const previousPlace = placesReference.current.get(key);
      places.set(key, place);
      if (!isEnabled || !previousPlace || typeof element.animate !== "function") continue;
      if (previousPlace.left === place.left && previousPlace.top === place.top) continue;
      const startTransform = `translate(${previousPlace.left - place.left}px, ${previousPlace.top - place.top}px)${currentTransform(element)}`;
      element.getAnimations?.().forEach((animation) => animation.cancel());
      element.animate(
        [{ transform: startTransform, offset: 0 }],
        { duration: MOVE_DURATION_MILLISECONDS, easing: MOVE_EASING },
      );
    }
    placesReference.current = places;
  });
}
