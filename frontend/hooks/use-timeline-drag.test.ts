import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useTimelineDrag } from "./use-timeline-drag";

const FIRST_FINGER = 1;
const SECOND_FINGER = 2;
const GAP_WIDTH_PIXELS = 100;
const OUTSIDE_X = 900;

function pointer(type: string, clientX: number, pointerId = FIRST_FINGER) {
  act(() => {
    window.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY: 10 }), { pointerId }));
  });
}

function setUp() {
  const spies = { drawAt: vi.fn(), onDrop: vi.fn(), onEscape: vi.fn() };
  let renderCount = 0;
  const { result } = renderHook(() => {
    renderCount += 1;
    return useTimelineDrag({
      trackReference: { current: null },
      gapAt: ({ clientX }) => (clientX >= OUTSIDE_X ? null : Math.floor(clientX / GAP_WIDTH_PIXELS)),
      ...spies,
    });
  });
  act(() => result.current.start({ clientX: 50, clientY: 10, pointerId: FIRST_FINGER }, null));
  return { ...spies, result, readRenderCount: () => renderCount };
}

describe("useTimelineDrag", () => {
  it("draws every move but renders only when the gap changes", () => {
    const { drawAt, result, readRenderCount } = setUp();
    pointer("pointermove", 110);
    const renderCountInGap = readRenderCount();

    [120, 130, 140].forEach((clientX) => pointer("pointermove", clientX));
    expect(readRenderCount()).toBe(renderCountInGap);
    expect(drawAt).toHaveBeenLastCalledWith({ clientX: 140, clientY: 10 });

    pointer("pointermove", 210);
    expect(result.current.hoverGap).toBe(2);
  });

  it("ignores a second finger", () => {
    const { onDrop, result } = setUp();
    pointer("pointermove", 110);
    pointer("pointermove", 310, SECOND_FINGER);
    pointer("pointerup", 310, SECOND_FINGER);
    expect(result.current).toMatchObject({ isDragging: true, hoverGap: 1 });

    pointer("pointerup", 110);
    expect(onDrop).toHaveBeenCalledExactlyOnceWith(1);
    expect(result.current.isDragging).toBe(false);
  });

  it("drops nothing outside the timeline and stops on Escape", () => {
    const outside = setUp();
    pointer("pointerup", OUTSIDE_X);
    expect(outside.onDrop).not.toHaveBeenCalled();
    expect(outside.result.current.isDragging).toBe(false);

    const escaped = setUp();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(escaped.onEscape).toHaveBeenCalledOnce();
    expect(escaped.result.current.isDragging).toBe(false);
  });
});
