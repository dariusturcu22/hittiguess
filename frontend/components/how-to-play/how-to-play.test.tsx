import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HowToPlay, HowToPlayButton } from "./how-to-play";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

describe("HowToPlay", () => {
  it("lists the five steps of a round in order", () => {
    render(<HowToPlay />);

    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(5);
    expect(screen.getByText("Listen")).toBeVisible();
    expect(screen.getByText("Win")).toBeVisible();
    expect(screen.getByText("The DJ plays a song on YouTube.")).toBeVisible();
  });

  it("explains rounds, bets, the DJ with the skip limit, room play and the audio check", () => {
    render(<HowToPlay />);

    for (const heading of ["Rounds", "Tokens and bets", "The DJ", "One room", "Online and the audio check"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeVisible();
    }
    expect(screen.getByText(/skip a song, at most 3 times a game/)).toBeVisible();
  });

  it("opens the panel from a button", () => {
    render(<HowToPlayButton>how to play</HowToPlayButton>);

    fireEvent.click(screen.getByRole("button", { name: "How to play" }));

    expect(screen.getByRole("dialog", { name: "How to play" })).toBeInTheDocument();
  });
});
