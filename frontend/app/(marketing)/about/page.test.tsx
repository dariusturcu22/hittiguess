import { render, screen, within } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import AboutPage, { metadata } from "./page";

describe("AboutPage", () => {
  it("exports correct document metadata", () => {
    expect(metadata.title).toBe("About");
    expect(metadata.alternates.canonical).toBe("/about");
    expect(metadata.description).toContain("Learn about hittiguess");
  });

  it("renders what hittiguess is", () => {
    render(<AboutPage />);

    expect(screen.getByRole("heading", { level: 1, name: /About hittiguess/i })).toBeDefined();
    expect(
      screen.getByText(/multiplayer music guessing game inspired by Hitster/i)
    ).toBeDefined();
  });

  it("renders how a round works across four sentences", () => {
    render(<AboutPage />);

    expect(
      screen.getByText(
        /The DJ plays the song on YouTube without showing the title or artist\./i
      )
    ).toBeDefined();
    expect(
      screen.getByText(
        /The active player listens and places the card on their timeline where they think the release year fits\./i
      )
    ).toBeDefined();
    expect(
      screen.getByText(
        /Other players can bet a token on a different spot before the year is revealed\./i
      )
    ).toBeDefined();
    expect(
      screen.getByText(
        /The release year is revealed\. Correct placements and winning bets earn cards, and the turn passes to the next player\./i
      )
    ).toBeDefined();
  });

  it("renders statements that it is free, open source, and has no ads from the project or third-party tracking", () => {
    render(<AboutPage />);

    expect(screen.getByText(/100% Free Forever/i)).toBeDefined();
    expect(screen.getByText(/Fully Open Source/i)).toBeDefined();
    expect(screen.getByText("No Ads From Us")).toBeDefined();
  });

  it("renders who builds hittiguess with GitHub link and author credit", () => {
    render(<AboutPage />);

    expect(screen.getByText(/Darius Turcu/i)).toBeDefined();
    const githubLink = screen.getByRole("link", { name: "View on GitHub" });
    expect(githubLink.getAttribute("href")).toBe("https://github.com/dariusturcu22/hittiguess");
  });

  it("renders the public footer with expected public links", () => {
    render(<AboutPage />);

    const footer = screen.getByRole("contentinfo");
    expect(footer).toBeDefined();
    expect(within(footer).getByRole("link", { name: /Privacy/i })).toBeDefined();
    expect(within(footer).getByRole("link", { name: /Terms/i })).toBeDefined();
    expect(within(footer).getByRole("link", { name: /Credits/i })).toBeDefined();
    expect(within(footer).getByRole("link", { name: /^About$/i })).toBeDefined();
  });
});
