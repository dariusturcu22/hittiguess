import { useEffect, useRef } from "react";

export interface WindowPointerDragHandlers {
  // A second finger on the screen must not move or end the drag.
  isTrackedPointer?: (pointerId: number) => boolean;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: (event: PointerEvent) => void;
  onPointerCancel: () => void;
  onEscape?: () => void;
  onAnimationFrame?: () => void;
  onCleanup?: () => void;
}

// Window-level pointer drag with an animation frame loop, so a drag keeps tracking
// when the pointer leaves the element it started on. The latest handlers run each frame.
export function useWindowPointerDrag(isDragging: boolean, handlers: WindowPointerDragHandlers) {
  const handlersReference = useRef(handlers);
  handlersReference.current = handlers;

  useEffect(() => {
    if (!isDragging) return;
    const isForeignPointer = (event: PointerEvent) => handlersReference.current.isTrackedPointer?.(event.pointerId) === false;
    function handlePointerMove(event: PointerEvent) {
      if (isForeignPointer(event)) return;
      handlersReference.current.onPointerMove(event);
    }
    function handlePointerUp(event: PointerEvent) {
      if (isForeignPointer(event)) return;
      handlersReference.current.onPointerUp(event);
    }
    function handlePointerCancel(event: PointerEvent) {
      if (isForeignPointer(event)) return;
      handlersReference.current.onPointerCancel();
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      handlersReference.current.onEscape?.();
    }
    let animationFrame = window.requestAnimationFrame(function animationFrameStep() {
      handlersReference.current.onAnimationFrame?.();
      animationFrame = window.requestAnimationFrame(animationFrameStep);
    });
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
      handlersReference.current.onCleanup?.();
    };
  }, [isDragging]);
}
