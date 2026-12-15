import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FitText } from "./fit-text";
import { SongCard } from "./game-pieces";

const MINIMUM_FONT_PIXELS = 12;
const SMALL_AREA_HEIGHT_PIXELS = 30;
const SMALL_AREA_WIDTH_PIXELS = 80;
const OVERFLOWING_TEXT_PIXELS = 1000;
const LONG_TITLE = "A title that is far too long to ever fit on one line of a song card";
const LONG_ARTISTS = "First Artist, Second Artist, Third Artist";
const SAMPLE_RELEASE_YEAR = 1999;

describe("FitText", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the font size at or above 12px when the text cannot fit the area", () => {
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(SMALL_AREA_HEIGHT_PIXELS);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(SMALL_AREA_WIDTH_PIXELS);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(OVERFLOWING_TEXT_PIXELS);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(OVERFLOWING_TEXT_PIXELS);

    render(<FitText text="A very long artist name that cannot fit" />);

    expect(screen.getByText("A very long artist name that cannot fit")).toHaveStyle({ fontSize: `${MINIMUM_FONT_PIXELS}px` });
  });
});

describe("SongCard text", () => {
  it("renders the full title and artists without truncation classes", () => {
    const { container } = render(<SongCard artist={LONG_ARTISTS} title={LONG_TITLE} year={SAMPLE_RELEASE_YEAR} />);

    expect(screen.getByText(LONG_TITLE)).toBeVisible();
    expect(screen.getByText(LONG_ARTISTS)).toBeVisible();
    expect(container.innerHTML).not.toContain("line-clamp");
    expect(container.innerHTML).not.toContain("truncate");
  });

  it("keeps the year in its own row between the artist and the title", () => {
    render(<SongCard artist="Artist" title="Title" year={SAMPLE_RELEASE_YEAR} />);

    const card = screen.getByText(String(SAMPLE_RELEASE_YEAR)).closest("article");
    const [, yearRow] = Array.from(card?.children ?? []);
    expect(card?.className).toContain("grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)]");
    expect(yearRow).toHaveTextContent(String(SAMPLE_RELEASE_YEAR));
  });
});
