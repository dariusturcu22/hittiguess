"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { useWindowPointerDrag } from "@/hooks/use-window-pointer-drag";
import { scrollTimelineAtEdge } from "@/lib/gameplay-drag";

export interface DragPoint {
  clientX: number;
  clientY: number;
}

interface TimelineDragOptions {
  trackReference: RefObject<HTMLDivElement | null>;
  gapAt: (point: DragPoint) => number | null;
  // Moves the drawing of the dragged piece. It must only write a transform.
  drawAt: (point: DragPoint) => void;
  onMove?: (point: DragPoint, hoverGap: number | null) => void;
  onDrop: (gapIndex: number) => void;
  onEscape?: () => void;
}

interface StartEvent extends DragPoint {
  pointerId?: number;
}

export interface TimelineDrag {
  isDragging: boolean;
  hoverGap: number | null;
  start: (event: StartEvent, initialGap: number | null) => void;
  cancel: () => void;
}

// Drags a card or a token over the timeline. The page renders only when the gap under the pointer
// changes, and only the finger that started the drag moves or drops the piece.
export function useTimelineDrag({ trackReference, gapAt, drawAt, onMove, onDrop, onEscape }: TimelineDragOptions): TimelineDrag {
  const [drag, setDrag] = useState<{ hoverGap: number | null } | null>(null);
  const pointReference = useRef<DragPoint | null>(null);
  const pointerIdReference = useRef<number | undefined>(undefined);
  const hoverGapReference = useRef<number | null>(null);
  const isDragging = drag !== null;

  function end() {
    pointReference.current = null;
    setDrag(null);
  }

  function updateGap(point: DragPoint) {
    const hoverGap = gapAt(point);
    if (hoverGapReference.current !== hoverGap) {
      hoverGapReference.current = hoverGap;
      setDrag({ hoverGap });
    }
    onMove?.(point, hoverGap);
  }

  useWindowPointerDrag(isDragging, {
    isTrackedPointer: (pointerId) => pointerId === pointerIdReference.current,
    onPointerMove: ({ clientX, clientY }) => {
      const point = { clientX, clientY };
      pointReference.current = point;
      // Reading the layout before the write keeps the browser from measuring the page twice.
      updateGap(point);
      drawAt(point);
    },
    onPointerUp: ({ clientX, clientY }) => {
      const gapIndex = gapAt({ clientX, clientY });
      end();
      if (gapIndex !== null) onDrop(gapIndex);
    },
    onPointerCancel: end,
    onEscape: () => {
      end();
      onEscape?.();
    },
    onAnimationFrame: () => {
      const point = pointReference.current;
      if (point && scrollTimelineAtEdge(trackReference.current, point.clientX)) updateGap(point);
    },
    onCleanup: () => {
      pointReference.current = null;
    },
  });

  // The dragged piece mounts with the drag, so its first position is written before the first paint.
  const drawAtReference = useRef(drawAt);
  useLayoutEffect(() => {
    drawAtReference.current = drawAt;
  });
  useLayoutEffect(() => {
    if (isDragging && pointReference.current) drawAtReference.current(pointReference.current);
  }, [isDragging]);

  return {
    isDragging,
    hoverGap: drag?.hoverGap ?? null,
    start(event, initialGap) {
      if (isDragging) return;
      pointReference.current = { clientX: event.clientX, clientY: event.clientY };
      pointerIdReference.current = event.pointerId;
      hoverGapReference.current = initialGap;
      setDrag({ hoverGap: initialGap });
    },
    cancel: end,
  };
}
