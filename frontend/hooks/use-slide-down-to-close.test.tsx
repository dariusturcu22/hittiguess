import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSlideDownToClose } from "@/hooks/use-slide-down-to-close";
import { Sheet, SheetContent, SheetTitle } from "@/components/shadcn/sheet";

const SHEET_HEIGHT_PIXELS = 400;
const SLOW_STEP_MILLISECONDS = 400;
const FAST_STEP_MILLISECONDS = 20;
const START_Y = 100;

function touchAt(clientY: number, clientX = 50) {
  return [{ clientX, clientY } as Touch];
}

function slide(element: Element, distance: number, stepMilliseconds: number, sideways = 0) {
  let now = 1_000;
  const send = (type: "touchStart" | "touchMove" | "touchEnd", clientY: number, clientX = 50) => {
    const touches = type === "touchEnd" ? [] : touchAt(clientY, clientX);
    const event = new Event(type.toLowerCase(), { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: touches }, timeStamp: { value: now } });
    fireEvent(element, event);
    now += stepMilliseconds;
  };
  send("touchStart", START_Y);
  send("touchMove", START_Y + distance / 2, 50 + sideways / 2);
  send("touchMove", START_Y + distance, 50 + sideways);
  send("touchEnd", START_Y + distance);
}

function renderSheet(side: "bottom" | "right" = "bottom") {
  const onOpenChange = vi.fn();
  render(
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent side={side} aria-describedby={undefined}>
        <SheetTitle>Account</SheetTitle>
        <input aria-label="Name" />
      </SheetContent>
    </Sheet>,
  );
  return { onOpenChange, sheet: screen.getByRole("dialog"), title: screen.getByText("Account") };
}

function mockLowerEdge(bottom: number) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ bottom } as DOMRect);
}

describe("useSlideDownToClose", () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(SHEET_HEIGHT_PIXELS);
    mockLowerEdge(window.innerHeight);
  });

  it("closes after a long slide down", () => {
    const { onOpenChange, title } = renderSheet();
    slide(title, 150, SLOW_STEP_MILLISECONDS);
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("closes after a short, quick slide down", () => {
    const { onOpenChange, title } = renderSheet();
    slide(title, 60, FAST_STEP_MILLISECONDS);
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("returns to its place after a short, slow slide", () => {
    const { onOpenChange, sheet, title } = renderSheet();
    slide(title, 60, SLOW_STEP_MILLISECONDS);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe("");
  });

  it("stays open for a slide up, a sideways slide and a slide in a text field", () => {
    const { onOpenChange, title } = renderSheet();
    slide(title, -200, FAST_STEP_MILLISECONDS);
    slide(title, 100, FAST_STEP_MILLISECONDS, 300);
    slide(screen.getByLabelText("Name"), 200, FAST_STEP_MILLISECONDS);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("scrolls instead of closing while the content is not at its top", () => {
    const { onOpenChange, sheet, title } = renderSheet();
    sheet.scrollTop = 80;
    slide(title, 200, FAST_STEP_MILLISECONDS);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("does nothing for a panel at the side", () => {
    const { onOpenChange, title } = renderSheet("right");
    slide(title, 200, FAST_STEP_MILLISECONDS);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("ignores a slide on a box in the middle of the window", () => {
    const { onOpenChange, title } = renderSheet();
    mockLowerEdge(window.innerHeight / 2);
    slide(title, 150, SLOW_STEP_MILLISECONDS);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("hands a bar that stays in the page back to its own styles", () => {
    const onClose = vi.fn();
    function Bar() { return <nav ref={useSlideDownToClose(true, onClose)}>Menu</nav>; }
    render(<Bar />);
    const bar = screen.getByRole("navigation");
    slide(bar, 150, SLOW_STEP_MILLISECONDS);
    expect(onClose).toHaveBeenCalledOnce();
    expect(bar.style.transform).toBe("");
    expect(bar.style.transition).toBe("");
  });
});
