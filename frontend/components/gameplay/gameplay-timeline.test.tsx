import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GameplayTimeline } from "./gameplay-timeline";

const TORN = { songId: 1, artist: "Natalie Imbruglia", title: "Torn", releaseYear: 1998, color: "89b4fa" };
const HEY_YA = { songId: 2, artist: "OutKast", title: "Hey Ya!", releaseYear: 2003, color: "a6e3a1" };
const EARLIEST = { songId: 3, artist: "Madonna", title: "Vogue", releaseYear: 1990, color: "f38ba8" };

function renderTimeline(cards: typeof TORN[]) {
  const trackReference = { current: null };
  return <GameplayTimeline cards={cards} slots={new Map()} trackReference={trackReference} />;
}

describe("GameplayTimeline", () => {
  it("keeps the element of a card when another card is inserted before it", () => {
    const { rerender } = render(renderTimeline([TORN, HEY_YA]));
    const tornElement = screen.getByText("Torn").closest("[data-timeline-card]");

    rerender(renderTimeline([EARLIEST, TORN, HEY_YA]));

    expect(screen.getByText("Torn").closest("[data-timeline-card]")).toBe(tornElement);
  });
});
