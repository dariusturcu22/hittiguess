import { act, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWindowPointerDrag } from "./use-window-pointer-drag";

function buildHandlers() {
  return {
    onPointerMove: vi.fn(),
    onPointerUp: vi.fn(),
    onPointerCancel: vi.fn(),
    onEscape: vi.fn(),
    onAnimationFrame: vi.fn(),
    onCleanup: vi.fn(),
  };
}
describe("useWindowPointerDrag", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("listens on the window while dragging and uses the latest handlers", () => {
    const handlers = buildHandlers();
    const { rerender, unmount } = renderHook(
      ({ isDragging, currentHandlers }) => useWindowPointerDrag(isDragging, currentHandlers),
      { initialProps: { isDragging: false, currentHandlers: handlers } },
    );

    fireEvent.pointerMove(window, { clientX: 10, clientY: 20 });
    expect(handlers.onPointerMove).not.toHaveBeenCalled();

    rerender({ isDragging: true, currentHandlers: handlers });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 20 });
    fireEvent.pointerUp(window, { clientX: 10, clientY: 20 });
    fireEvent.pointerCancel(window);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(handlers.onPointerMove).toHaveBeenCalledTimes(1);
    expect(handlers.onPointerUp).toHaveBeenCalledTimes(1);
    expect(handlers.onPointerCancel).toHaveBeenCalledTimes(1);
    expect(handlers.onEscape).toHaveBeenCalledTimes(1);

    const nextHandlers = buildHandlers();
    rerender({ isDragging: true, currentHandlers: nextHandlers });
    fireEvent.pointerMove(window, { clientX: 30, clientY: 40 });
    expect(handlers.onPointerMove).toHaveBeenCalledTimes(1);
    expect(nextHandlers.onPointerMove).toHaveBeenCalledTimes(1);

    unmount();
    expect(nextHandlers.onCleanup).toHaveBeenCalledTimes(1);
    fireEvent.pointerMove(window, { clientX: 50, clientY: 60 });
    expect(nextHandlers.onPointerMove).toHaveBeenCalledTimes(1);
  });

  it("runs the animation frame loop while dragging and cancels it on cleanup", () => {
    let frameCallback: FrameRequestCallback | undefined;
    const requestFrame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frameCallback = callback;
      return 42;
    });
    const cancelFrame = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    const handlers = buildHandlers();
    const { unmount } = renderHook(() => useWindowPointerDrag(true, handlers));

    expect(requestFrame).toHaveBeenCalledTimes(1);
    act(() => frameCallback?.(16));
    expect(handlers.onAnimationFrame).toHaveBeenCalledTimes(1);

    unmount();
    expect(cancelFrame).toHaveBeenCalledWith(42);
    expect(handlers.onCleanup).toHaveBeenCalledTimes(1);
  });
});
