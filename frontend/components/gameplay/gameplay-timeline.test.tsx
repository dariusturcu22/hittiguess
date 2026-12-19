import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GameplayTimeline } from "./gameplay-timeline";

const TORN = { songId: 1, artist: "Natalie Imbruglia", title: "Torn", releaseYear: 1998, color: "89b4fa" };
const HEY_YA = { songId: 2, artist: "OutKast", title: "Hey Ya!", releaseYear: 2003, color: "a6e3a1" };
const EARLIEST = { songId: 3, artist: "Madonna", title: "Vogue", releaseYear: 1990, color: "f38ba8" };
const TRACK_CLIENT_WIDTH_PIXELS = 800;
const TRACK_SCROLL_WIDTH_PIXELS = 2000;
const WHEEL_DELTA_PIXELS = 120;
const ARROW_STEP_VIEWPORT_RATIO = 0.8;

function renderTimeline(cards: typeof TORN[]) {
  const trackReference = { current: null };
  return <GameplayTimeline cards={cards} slots={new Map()} trackReference={trackReference} />;
}

function sizeTrack(track: HTMLElement) {
  Object.defineProperty(track, "clientWidth", { configurable: true, value: TRACK_CLIENT_WIDTH_PIXELS });
  Object.defineProperty(track, "scrollWidth", { configurable: true, value: TRACK_SCROLL_WIDTH_PIXELS });
  fireEvent.scroll(track);
}

describe("GameplayTimeline", () => {
  it("keeps the element of a card when another card is inserted before it", () => {
    const { rerender } = render(renderTimeline([TORN, HEY_YA]));
    const tornElement = screen.getByText("Torn").closest("[data-timeline-card]");

    rerender(renderTimeline([EARLIEST, TORN, HEY_YA]));

    expect(screen.getByText("Torn").closest("[data-timeline-card]")).toBe(tornElement);
  });

  it("scrolls the row with the wheel", () => {
    const { container } = render(renderTimeline([TORN, HEY_YA]));
    const track = container.querySelector<HTMLElement>("[data-timeline-track]");
    if (!track) throw new Error("timeline track is missing");

    fireEvent.wheel(track, { deltaY: WHEEL_DELTA_PIXELS });

    expect(track.scrollLeft).toBe(WHEEL_DELTA_PIXELS);
  });

  it("leaves a horizontal swipe to the browser", () => {
    const { container } = render(renderTimeline([TORN, HEY_YA]));
    const track = container.querySelector<HTMLElement>("[data-timeline-track]");
    if (!track) throw new Error("timeline track is missing");

    fireEvent.wheel(track, { deltaX: WHEEL_DELTA_PIXELS, deltaY: 0 });

    expect(track.scrollLeft).toBe(0);
  });

  it("hides the arrows when the row fits", () => {
    render(renderTimeline([TORN, HEY_YA]));

    expect(screen.queryByRole("button", { name: "View earlier timeline cards" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View later timeline cards" })).toBeNull();
  });

  it("enables the forward arrow only while the row overflows", () => {
    const { container } = render(renderTimeline([TORN, HEY_YA]));
    const track = container.querySelector<HTMLElement>("[data-timeline-track]");
    if (!track) throw new Error("timeline track is missing");
    const scrollBy = vi.fn();
    track.scrollBy = scrollBy;

    sizeTrack(track);

    const earlierArrow = screen.getByRole("button", { name: "View earlier timeline cards" });
    const laterArrow = screen.getByRole("button", { name: "View later timeline cards" });
    expect(earlierArrow).toBeDisabled();
    expect(laterArrow).toBeEnabled();

    fireEvent.click(laterArrow);

    expect(scrollBy).toHaveBeenCalledWith({ left: TRACK_CLIENT_WIDTH_PIXELS * ARROW_STEP_VIEWPORT_RATIO, behavior: "smooth" });
  });

  it("hides scroll arrows for a small overhang on a locked timeline", () => {
    const trackReference = { current: null };
    const { container } = render(<GameplayTimeline cards={[TORN]} slots={new Map()} trackReference={trackReference} isLockedStage />);
    const track = container.querySelector<HTMLElement>("[data-timeline-track]");
    if (!track) throw new Error("timeline track is missing");

    Object.defineProperty(track, "clientWidth", { configurable: true, value: 390 });
    Object.defineProperty(track, "scrollWidth", { configurable: true, value: 406 });
    fireEvent.scroll(track);

    expect(screen.queryByRole("button", { name: "View earlier timeline cards" })).toBeNull();
    expect(screen.queryByRole("button", { name: "View later timeline cards" })).toBeNull();

    Object.defineProperty(track, "scrollWidth", { configurable: true, value: 450 });
    fireEvent.scroll(track);

    expect(screen.getByRole("button", { name: "View later timeline cards" })).toBeEnabled();
  });
});
