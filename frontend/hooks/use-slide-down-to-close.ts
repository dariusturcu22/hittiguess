import { useCallback, useEffect, useRef, useState } from "react";

const SLIDE_START_PIXELS = 6;
const CLOSE_DISTANCE_SHARE = 0.25;
const CLOSE_SPEED_PIXELS_PER_MILLISECOND = 0.5;
const RETURN_TRANSITION = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
const OPEN_STATE = "open";
// A surface that ends above this distance from the lower edge of the window is a centered box, not a bottom sheet.
const BOTTOM_EDGE_TOLERANCE_PIXELS = 8;
// These controls use the finger themselves.
const OWN_GESTURE_SELECTOR = 'input, textarea, select, [role="slider"], [contenteditable="true"]';

interface Slide {
  startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  speed: number;
  isMoving: boolean;
}

function isScrolledDown(target: Element, surface: HTMLElement): boolean {
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element.scrollTop > 0) return true;
    if (element === surface) return false;
  }
  return false;
}

function isAtBottomEdge(surface: HTMLElement): boolean {
  return surface.getBoundingClientRect().bottom >= window.innerHeight - BOTTOM_EDGE_TOLERANCE_PIXELS;
}

function resetPosition(surface: HTMLElement) {
  surface.style.transition = RETURN_TRANSITION;
  surface.style.transform = "";
}

/**
 * Lets a finger slide a bottom sheet down to close it. The slide starts only when the content is at its top,
 * so scrolling a long sheet still works. The leave animation continues from the place where the finger let go.
 */
export function useSlideDownToClose(isEnabled: boolean, onClose: (() => void) | undefined) {
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const onCloseReference = useRef(onClose);
  useEffect(() => { onCloseReference.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!isEnabled || !surface) return;
    let slide: Slide | null = null;

    const start = (event: TouchEvent) => {
      const [touch] = event.touches;
      const target = event.target;
      if (event.touches.length !== 1 || !touch || !(target instanceof Element)) { slide = null; return; }
      // A pop-up inside the sheet sends its touches through React only, so the target must be in this element.
      if (!surface.contains(target) || target.closest(OWN_GESTURE_SELECTOR) || isScrolledDown(target, surface) || !isAtBottomEdge(surface)) return;
      slide = { startX: touch.clientX, startY: touch.clientY, lastY: touch.clientY, lastTime: event.timeStamp, speed: 0, isMoving: false };
    };

    const move = (event: TouchEvent) => {
      const [touch] = event.touches;
      if (!slide || !touch) return;
      const distance = touch.clientY - slide.startY;
      if (!slide.isMoving) {
        const sideways = Math.abs(touch.clientX - slide.startX);
        if (distance <= -SLIDE_START_PIXELS || sideways > Math.max(distance, SLIDE_START_PIXELS)) { slide = null; return; }
        if (distance < SLIDE_START_PIXELS) return;
        slide.isMoving = true;
        surface.style.transition = "none";
      }
      if (event.cancelable) event.preventDefault();
      const elapsed = event.timeStamp - slide.lastTime;
      if (elapsed > 0) slide.speed = (touch.clientY - slide.lastY) / elapsed;
      slide.lastY = touch.clientY;
      slide.lastTime = event.timeStamp;
      surface.style.transform = `translateY(${Math.max(0, distance)}px)`;
    };

    const finish = () => {
      const finished = slide;
      slide = null;
      if (!finished?.isMoving) return;
      const distance = finished.lastY - finished.startY;
      const isFarEnough = distance > surface.offsetHeight * CLOSE_DISTANCE_SHARE;
      const isFastEnough = finished.speed > CLOSE_SPEED_PIXELS_PER_MILLISECOND;
      if (!isFarEnough && !isFastEnough) { resetPosition(surface); return; }
      onCloseReference.current?.();
      if (surface.dataset.state === undefined) {
        // This surface stays in the page while it is closed, so its own styles move it from here.
        surface.style.transition = "";
        surface.style.transform = "";
        return;
      }
      // A sheet that must stay open, for example while it saves, refuses to close and returns to its place.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (surface.isConnected && surface.dataset.state === OPEN_STATE) resetPosition(surface);
      }));
    };

    const cancel = () => {
      if (slide?.isMoving) resetPosition(surface);
      slide = null;
    };

    surface.addEventListener("touchstart", start, { passive: true });
    surface.addEventListener("touchmove", move, { passive: false });
    surface.addEventListener("touchend", finish);
    surface.addEventListener("touchcancel", cancel);
    return () => {
      surface.removeEventListener("touchstart", start);
      surface.removeEventListener("touchmove", move);
      surface.removeEventListener("touchend", finish);
      surface.removeEventListener("touchcancel", cancel);
    };
  }, [isEnabled, surface]);

  return useCallback((element: HTMLElement | null) => setSurface(element), []);
}
