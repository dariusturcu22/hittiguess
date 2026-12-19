"use client";

import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

import { computeLobbyOrbit, orbitPath, type LobbyOrbit, type Rectangle } from "@/lib/lobby-orbit";

const PHONE_BREAKPOINT_PIXELS = 768;
export const ORBIT_OBSTACLE_SELECTOR = "[data-orbit-obstacle]";
const MEASURING_ATTRIBUTE = "data-measuring";

export type LobbyArrangement =
  | { kind: "grid" }
  | { kind: "orbit"; orbit: LobbyOrbit; path: string };

function isPhoneViewport(): boolean {
  return window.innerWidth < PHONE_BREAKPOINT_PIXELS;
}

function subscribeToViewport(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

export function useIsPhoneLobby(): boolean {
  return useSyncExternalStore(subscribeToViewport, isPhoneViewport, () => false);
}

function measureArrangement(stage: HTMLElement, seatCount: number): LobbyArrangement {
  if (isPhoneViewport()) return { kind: "grid" };
  // The controls are measured where they sit with the seats out of the flow, whatever is shown now.
  const scrollOffset = stage.scrollTop;
  stage.setAttribute(MEASURING_ATTRIBUTE, "");
  const stageRectangle = stage.getBoundingClientRect();
  // Rectangles include any CSS zoom or transform, the ellipse is drawn in layout pixels.
  const scale = stage.offsetWidth > 0 ? stageRectangle.width / stage.offsetWidth : 1;
  const obstacles: Rectangle[] = [...stage.querySelectorAll(ORBIT_OBSTACLE_SELECTOR)]
    .map((element) => element.getBoundingClientRect())
    .filter((rectangle) => rectangle.width > 0 && rectangle.height > 0)
    .map((rectangle) => ({
      left: (rectangle.left - stageRectangle.left) / scale,
      right: (rectangle.right - stageRectangle.left) / scale,
      top: (rectangle.top - stageRectangle.top) / scale,
      bottom: (rectangle.bottom - stageRectangle.top) / scale,
    }));
  stage.removeAttribute(MEASURING_ATTRIBUTE);
  stage.scrollTop = scrollOffset;
  const width = stageRectangle.width / scale;
  const height = stageRectangle.height / scale;
  const orbit = computeLobbyOrbit({ width, height, seatCount, obstacles });
  if (!orbit) return { kind: "grid" };
  return { kind: "orbit", orbit, path: orbitPath(width, height, orbit) };
}

/** Sizes the seat ellipse from the rendered stage and the controls marked as obstacles. */
export function useLobbyOrbit(seatCount: number) {
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [arrangement, setArrangement] = useState<LobbyArrangement>({ kind: "grid" });

  const measure = useCallback(() => {
    if (!stage) return;
    const next = measureArrangement(stage, seatCount);
    setArrangement((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [seatCount, stage]);

  // Measured before paint, and again after every render because the lobby state changes the controls.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(measure);

  useEffect(() => {
    if (!stage) return;
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(stage);
    stage.querySelectorAll(ORBIT_OBSTACLE_SELECTOR).forEach((element) => resizeObserver.observe(element));
    window.addEventListener("resize", measure);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", measure);
    };
  });

  return { setStage, arrangement };
}
