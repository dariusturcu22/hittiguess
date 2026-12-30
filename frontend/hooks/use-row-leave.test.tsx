import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { rowLeaveMilliseconds, useRowLeave } from "./use-row-leave";

const animate = vi.fn(() => ({ cancel: vi.fn() }));

function Row({ isLeaving }: { isLeaving: boolean }) {
  const rowRef = useRowLeave<HTMLDivElement>(isLeaving);
  return <div ref={rowRef}>row</div>;
}

describe("useRowLeave", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    animate.mockClear();
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  });

  it("fades the row first and closes its space after that", () => {
    Object.defineProperty(HTMLElement.prototype, "animate", { value: animate, configurable: true });
    const { rerender } = render(<Row isLeaving={false} />);
    expect(animate).not.toHaveBeenCalled();

    rerender(<Row isLeaving />);

    expect(animate).toHaveBeenCalledWith(
      [expect.objectContaining({ opacity: 1 }), expect.objectContaining({ opacity: 0 }), expect.objectContaining({ opacity: 0, height: "0px" })],
      expect.objectContaining({ fill: "forwards" }),
    );
  });

  it("takes no time under reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(rowLeaveMilliseconds()).toBe(0);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(rowLeaveMilliseconds()).toBeGreaterThan(0);
  });
});
