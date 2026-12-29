import { useRef } from "react";
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useMovingItems } from "./use-moving-items";

function Row({ left, transform, isEnabled = true }: { left: number; transform?: string; isEnabled?: boolean }) {
  const rowReference = useRef<HTMLDivElement>(null);
  useMovingItems(rowReference, isEnabled);
  return <div ref={rowReference}><p data-moving-key="card" data-left={left} style={{ transform }} /></div>;
}

describe("useMovingItems", () => {
  const animate = vi.fn();

  beforeEach(() => {
    HTMLElement.prototype.animate = animate;
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function offsetLeft(this: HTMLElement) { return Number(this.dataset.left ?? 0); });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    animate.mockReset();
    Reflect.deleteProperty(HTMLElement.prototype, "animate");
  });

  it("starts at the old place and leaves the end to the item itself", () => {
    const { rerender } = render(<Row left={100} />);
    expect(animate).not.toHaveBeenCalled();

    rerender(<Row left={160} />);

    expect(animate).toHaveBeenCalledWith([{ transform: "translate(-60px, 0px)", offset: 0 }], expect.anything());
  });

  it("keeps the shift and the turn of the item at the start", () => {
    const { rerender } = render(<Row left={100} />);

    rerender(<Row left={160} transform="matrix(1, 0, 0, 1, 20, 0)" />);

    expect(animate).toHaveBeenCalledWith([{ transform: "translate(-60px, 0px) matrix(1, 0, 0, 1, 20, 0)", offset: 0 }], expect.anything());
  });

  it("sees no move when a row only becomes the parent that offsets count from", () => {
    const rowOffset = 60;
    let isRowParent = false;
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(function offsetParent(this: HTMLElement) { return isRowParent && this.dataset.movingKey ? this.parentElement : null; });
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function offsetLeft(this: HTMLElement) {
      if (!this.dataset.movingKey) return rowOffset;
      return isRowParent ? 40 : 40 + rowOffset;
    });
    const { rerender } = render(<Row left={0} />);

    isRowParent = true;
    rerender(<Row left={0} />);

    expect(animate).not.toHaveBeenCalled();
  });

  it("does not move an item that stays, or anything with reduced motion", () => {
    const { rerender } = render(<Row left={100} />);
    rerender(<Row left={100} />);
    rerender(<Row left={160} isEnabled={false} />);

    expect(animate).not.toHaveBeenCalled();
  });
});
