import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { QuestionCard, SongCard } from "./song-card";

const SIX_ARTISTS = "Jennifer Lopez, Ariana Grande, Christina Aguilera, Kelly Clarkson, Alessia Cara, Jason Derulo";
const LONG_TITLE = "Several Species of Small Furry Animals Gathered Together in a Cave and Grooving with a Pict";
const SAMPLE_RELEASE_YEAR = 1999;
const YEAR_SIZE_RATIO = "0.25";
const TEXT_SIZE_RATIO = "0.078";

describe("SongCard", () => {
  it("is a square with the shared frame", () => {
    render(<SongCard artist="Artist" title="Title" year={SAMPLE_RELEASE_YEAR} />);

    const card = screen.getByRole("article");
    expect(card).toHaveClass("size-[var(--card-size,168px)]", "rounded-[22px]", "border-[5px]", "border-background", "shadow-[6px_6px_0_var(--shadow-color)]");
  });

  it("centers the year and sizes it from the card side", () => {
    render(<SongCard artist="Artist" title="Title" year={SAMPLE_RELEASE_YEAR} />);

    const year = screen.getByText(String(SAMPLE_RELEASE_YEAR));
    expect(year).toHaveClass("absolute", "top-1/2", "-translate-y-1/2", "font-display");
    expect(year.getAttribute("style")).toContain(YEAR_SIZE_RATIO);
  });

  it("gives the artist and the title equal boxes above and below the year", () => {
    render(<SongCard artist="Artist" title="Title" year={SAMPLE_RELEASE_YEAR} />);

    const artistBox = screen.getByText("Artist").parentElement;
    const titleBox = screen.getByText("Title").parentElement;
    expect(artistBox).toHaveClass("h-[29%]", "inset-x-[6%]", "top-[4%]", "font-bold", "uppercase");
    expect(titleBox).toHaveClass("h-[29%]", "inset-x-[6%]", "bottom-[4%]", "font-medium");
    expect(artistBox?.getAttribute("style")).toContain(TEXT_SIZE_RATIO);
    expect(titleBox?.getAttribute("style")).toContain(TEXT_SIZE_RATIO);
  });

  it("renders six artists and a very long title in full", () => {
    const { container } = render(<SongCard artist={SIX_ARTISTS} title={LONG_TITLE} year={SAMPLE_RELEASE_YEAR} />);

    expect(screen.getByText(SIX_ARTISTS)).toBeVisible();
    expect(screen.getByText(LONG_TITLE)).toBeVisible();
    expect(container.innerHTML).not.toContain("line-clamp");
    expect(container.innerHTML).not.toContain("truncate");
  });

  it("names a missing artist, title and year", () => {
    render(<SongCard artist="" title="" />);

    expect(screen.getByText("Unknown artist")).toBeInTheDocument();
    expect(screen.getByText("Untitled")).toBeInTheDocument();
    expect(screen.getByText("?")).toBeInTheDocument();
  });

  it("reads a color without a leading hash", () => {
    render(<SongCard color="89b4fa" />);

    expect(screen.getByRole("article")).toHaveStyle({ backgroundColor: "#89b4fa" });
  });
});

describe("QuestionCard", () => {
  it("uses the frame of the song card", () => {
    render(<QuestionCard />);

    expect(screen.getByRole("img", { name: "Locked card" })).toHaveClass("size-[var(--card-size,168px)]", "rounded-[22px]", "border-[5px]", "shadow-[6px_6px_0_var(--shadow-color)]");
  });

  it("fills a card with a mark of its own in the frame of the song card", () => {
    render(<QuestionCard mark="4" color="#a6e3a1" label="Four" />);

    const card = screen.getByRole("img", { name: "Four" });
    expect(card).toHaveTextContent("4");
    expect(card).toHaveClass("rounded-[22px]", "border-[5px]", "border-background");
    expect(card).toHaveStyle({ backgroundColor: "#a6e3a1" });
  });
});
