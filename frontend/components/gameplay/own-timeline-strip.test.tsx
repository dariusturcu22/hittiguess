import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OwnTimelineStrip, stripColumnCount } from "./own-timeline-strip";

const TARGET_CARD_COUNT = 20;
const FIRST_YEAR = 1960;

function cards(count: number) {
  return Array.from({ length: count }, (_unused, cardIndex) => ({ songId: cardIndex + 1, releaseYear: FIRST_YEAR + cardIndex, color: "89b4fa" }));
}

describe("OwnTimelineStrip", () => {
  it.each([[4, 4], [12, 12], [13, 7], [19, 10], [20, 10]])("lays %i cards out in %i columns", (cardCount, columnCount) => {
    expect(stripColumnCount(cardCount)).toBe(columnCount);
  });

  it("shows every year in the given order with the count against the target", () => {
    render(<OwnTimelineStrip cards={cards(19)} targetCardCount={TARGET_CARD_COUNT} />);

    const years = screen.getAllByRole("listitem").map((item) => Number(item.textContent));
    expect(years).toEqual(cards(19).map((card) => card.releaseYear));
    expect(screen.getByText("19/20")).toBeVisible();
  });
});
